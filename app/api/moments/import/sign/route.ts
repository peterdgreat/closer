import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";
import { validateUpload } from "@/lib/media";
import { buildObjectKey, signUploadUrl } from "@/lib/r2";
import { requireEnv } from "@/lib/env";
import { createUploadAuthorization } from "@/lib/upload-auth";

export const runtime = "nodejs";

const bodySchema = z.object({
  importId: z.string().uuid(),
  familyId: z.string().uuid(),
  childId: z.string().uuid(),
  kind: z.enum(["moment_image", "moment_video"]),
  mimeType: z.string(),
  size: z.number().int().positive(),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  hashAlgorithm: z.literal("sha256"),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { importId, familyId, childId, kind, mimeType, size, contentHash, hashAlgorithm } = parsed.data;

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) return Response.json({ error: "Only parents can add memories" }, { status: 403 });
  const { data: child } = await supabase
    .from("children")
    .select("id")
    .eq("id", childId)
    .eq("family_id", familyId)
    .maybeSingle();
  if (!child) return Response.json({ error: "Child not found in this family" }, { status: 404 });

  const problem = validateUpload(kind, mimeType, size);
  if (problem) return Response.json({ error: problem }, { status: 400 });

  const objectKey = buildObjectKey({ familyId, kind, mimeType });
  const { error: stageError } = await supabase.rpc("stage_memory_object", {
    p_family: familyId, p_key: objectKey,
  });
  if (stageError) return Response.json({ error: "Could not stage upload" }, { status: 503 });
  const authorization = createUploadAuthorization({ importId, familyId, objectKey, mimeType, size, contentHash, hashAlgorithm }, requireEnv("R2_SECRET_ACCESS_KEY"));
  const uploadUrl = await signUploadUrl(objectKey, mimeType);
  return Response.json({ upload: { importId, familyId, objectKey, mimeType, size, kind, contentHash, hashAlgorithm, uploadUrl, authorization } });
}