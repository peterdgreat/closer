import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";
import { headObject } from "@/lib/r2";
import { requireEnv } from "@/lib/env";
import { createUploadAuthorization } from "@/lib/upload-auth";

export const runtime = "nodejs";

const bodySchema = z.object({
  importId: z.string().uuid(),
  familyId: z.string().uuid(),
  childId: z.string().uuid(),
  items: z.array(z.object({
    objectKey: z.string().min(1).max(512),
    kind: z.enum(["moment_image", "moment_video"]),
    mimeType: z.string(),
    size: z.number().int().positive(),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  })).min(1).max(9),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { importId, familyId, childId, items } = parsed.data;

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) return Response.json({ error: "Only parents can resume these memories" }, { status: 403 });
  const { data: child } = await supabase.from("children").select("id")
    .eq("id", childId).eq("family_id", familyId).maybeSingle();
  if (!child) return Response.json({ error: "Child not found in this family" }, { status: 404 });

  const recovered = [];
  for (const item of items) {
    const folder = item.kind === "moment_video" ? "videos" : "moments";
    if (!item.objectKey.startsWith(`families/${familyId}/${folder}/`)) {
      return Response.json({ error: "Invalid recovery selection" }, { status: 400 });
    }
    try {
      const head = await headObject(item.objectKey);
      if (head.size !== item.size || head.contentType !== item.mimeType) continue;
    } catch {
      continue;
    }
    const authorization = createUploadAuthorization({
      importId,
      familyId,
      objectKey: item.objectKey,
      mimeType: item.mimeType,
      size: item.size,
      contentHash: item.contentHash,
      hashAlgorithm: "sha256",
    }, requireEnv("R2_SECRET_ACCESS_KEY"));
    recovered.push({ objectKey: item.objectKey, authorization });
  }
  return Response.json({ recovered });
}