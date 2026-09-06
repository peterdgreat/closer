import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { signViewUrl } from "@/lib/r2";

const bodySchema = z.object({
  familyId: z.string().uuid(),
  objectKeys: z.array(z.string().min(8).max(512)).min(1).max(40),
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
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const { familyId, objectKeys } = parsed.data;
  const prefix = `families/${familyId}/`;

  const { data: member } = await supabase.rpc("is_family_member", { p_family_id: familyId });
  if (!member) {
    return Response.json({ error: "Not allowed" }, { status: 403 });
  }

  const { data: mediaRows } = await supabase
    .from("media")
    .select("object_key")
    .eq("family_id", familyId)
    .in("object_key", objectKeys);

  const { data: children } = await supabase
    .from("children")
    .select("profile_image_key")
    .eq("family_id", familyId);

  const allowed = new Set<string>([
    ...(mediaRows ?? []).map((row) => row.object_key),
    ...(children ?? []).map((row) => row.profile_image_key).filter((key): key is string => Boolean(key)),
  ]);

  const urls: Record<string, string> = {};
  for (const key of objectKeys) {
    if (!key.startsWith(prefix) || !allowed.has(key)) {
      return Response.json({ error: "Not allowed" }, { status: 403 });
    }
    urls[key] = await signViewUrl(key);
  }

  return Response.json({ urls });
}
