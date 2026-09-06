import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { buildObjectKey, signUploadUrl } from "@/lib/r2";
import { MAX_IMAGES_PER_MOMENT, MAX_VIDEOS_PER_MOMENT, UploadKind, validateUpload } from "@/lib/media";

export const runtime = "nodejs";

const fileSchema = z.object({
  kind: z.enum(["moment_image", "moment_video", "child_avatar"]),
  mimeType: z.string(),
  size: z.number().int().positive(),
});

const bodySchema = z.object({
  familyId: z.string().uuid(),
  files: z.array(fileSchema).min(1).max(MAX_IMAGES_PER_MOMENT + MAX_VIDEOS_PER_MOMENT),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Sign in required" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: "Invalid upload request" }, { status: 400 });
  }

  const { familyId, files } = parsed.data;

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) {
    return Response.json({ error: "Only parents can upload" }, { status: 403 });
  }

  const imageCount = files.filter((file) => file.kind === "moment_image").length;
  const videoCount = files.filter((file) => file.kind === "moment_video").length;
  if (imageCount > MAX_IMAGES_PER_MOMENT || videoCount > MAX_VIDEOS_PER_MOMENT) {
    return Response.json({ error: "Too many files for one moment" }, { status: 400 });
  }

  const signed = [];
  for (const file of files) {
    const problem = validateUpload(file.kind as UploadKind, file.mimeType, file.size);
    if (problem) {
      return Response.json({ error: problem }, { status: 400 });
    }
    const objectKey = buildObjectKey({
      familyId,
      kind: file.kind as UploadKind,
      mimeType: file.mimeType,
    });
    const uploadUrl = await signUploadUrl(objectKey, file.mimeType);
    signed.push({
      objectKey,
      uploadUrl,
      mimeType: file.mimeType,
      size: file.size,
      kind: file.kind,
    });
  }

  return Response.json({ uploads: signed });
}
