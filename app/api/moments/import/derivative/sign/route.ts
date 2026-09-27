import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";
import { mediaVariantKey } from "@/lib/media-variants";
import { signUploadUrl } from "@/lib/r2";
import { verifyUploadAuthorization } from "@/lib/upload-auth";
import { requireEnv } from "@/lib/env";

export const runtime = "nodejs";

const bodySchema = z.object({
  importId: z.string().uuid(),
  familyId: z.string().uuid(),
  childId: z.string().uuid(),
  originalKey: z.string().min(1).max(512),
  originalMimeType: z.string(),
  originalSize: z.number().int().positive(),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  authorization: z.string().min(20).max(200),
  variant: z.enum(["thumbnail", "display"]),
  variantMimeType: z.literal("image/jpeg"),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const data = parsed.data;
  if (!data.originalKey.startsWith(`families/${data.familyId}/moments/`)) {
    return Response.json({ error: "Invalid image selection" }, { status: 400 });
  }
  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: data.familyId });
  if (!parent) return Response.json({ error: "Only parents can add memories" }, { status: 403 });
  const { data: child } = await supabase.from("children").select("id").eq("id", data.childId).eq("family_id", data.familyId).maybeSingle();
  if (!child) return Response.json({ error: "Child not found in this family" }, { status: 404 });
  const authorized = verifyUploadAuthorization({
    importId: data.importId,
    familyId: data.familyId,
    objectKey: data.originalKey,
    mimeType: data.originalMimeType,
    size: data.originalSize,
    contentHash: data.contentHash,
    hashAlgorithm: "sha256",
  }, data.authorization, requireEnv("R2_SECRET_ACCESS_KEY"));
  if (!authorized) return Response.json({ error: "This derivative is not authorized" }, { status: 403 });
  const objectKey = mediaVariantKey(data.originalKey, data.variant);
  return Response.json({ objectKey, uploadUrl: await signUploadUrl(objectKey, data.variantMimeType) });
}