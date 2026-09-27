import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";
import { deleteR2Objects } from "@/lib/r2-cleanup";
import { mediaPosterKey, mediaVariantKey } from "@/lib/media-variants";

export const runtime = "nodejs";

const bodySchema = z.object({
  familyId: z.string().uuid(),
  objectKeys: z.array(z.string().min(8).max(512)).min(1).max(100),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { familyId, objectKeys } = parsed.data;

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) return Response.json({ error: "Only parents can manage family uploads" }, { status: 403 });

  if (objectKeys.some((key) =>
    !key.startsWith(`families/${familyId}/moments/`)
    && !key.startsWith(`families/${familyId}/videos/`)
  )) {
    return Response.json({ error: "Invalid upload selection" }, { status: 400 });
  }

  const { data: linked, error } = await supabase
    .from("media")
    .select("object_key")
    .eq("family_id", familyId)
    .in("object_key", objectKeys);
  if (error) return Response.json({ error: "Could not verify existing memories" }, { status: 400 });

  const linkedKeys = new Set((linked ?? []).map((row) => row.object_key));
  const candidates = [...new Set(objectKeys)]
    .filter((key) => !linkedKeys.has(key))
    .flatMap((key) => key.includes("/videos/")
      ? [key, mediaPosterKey(key)]
      : [key, mediaVariantKey(key, "thumbnail"), mediaVariantKey(key, "display")]);
  const result = await deleteR2Objects(candidates);
  if (result.errors.length) {
    return Response.json({ error: "Some unused files couldn't be cleaned up" }, { status: 502 });
  }
  return Response.json({ removed: result.deleted.length });
}