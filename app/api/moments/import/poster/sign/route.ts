import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";
import { mediaPosterKey } from "@/lib/media-variants";
import { signUploadUrl } from "@/lib/r2";

export const runtime = "nodejs";

const bodySchema = z.object({
  importId: z.string().uuid(),
  familyId: z.string().uuid(),
  childId: z.string().uuid(),
  originalKey: z.string().min(1).max(512),
  size: z.number().int().positive().max(5 * 1024 * 1024),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { familyId, childId, originalKey, size } = parsed.data;
  if (!originalKey.startsWith(`families/${familyId}/videos/`)) {
    return Response.json({ error: "Invalid video selection" }, { status: 400 });
  }

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) return Response.json({ error: "Only parents can add memories" }, { status: 403 });
  const { data: child } = await supabase.from("children").select("id").eq("id", childId).eq("family_id", familyId).maybeSingle();
  if (!child) return Response.json({ error: "Child not found in this family" }, { status: 404 });

  const objectKey = mediaPosterKey(originalKey);
  const uploadUrl = await signUploadUrl(objectKey, "image/jpeg");
  return Response.json({ objectKey, uploadUrl, mimeType: "image/jpeg", size });
}