import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { signViewUrl } from "@/lib/r2";

const bodySchema = z.object({
  familyId: z.string().uuid().optional(),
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
  const urls: Record<string, string> = {};

  const familyPrefix = familyId ? `families/${familyId}/` : null;
  const userAvatarPrefix = `users/${user.id}/avatars/`;

  const familyKeys: string[] = [];
  const userAvatarKeys: string[] = [];

  for (const key of objectKeys) {
    if (familyPrefix && key.startsWith(familyPrefix)) {
      familyKeys.push(key);
    } else if (key.startsWith(userAvatarPrefix)) {
      userAvatarKeys.push(key);
    } else {
      return Response.json({ error: "Not allowed" }, { status: 403 });
    }
  }

  if (familyKeys.length > 0) {
    if (!familyId) {
      return Response.json({ error: "familyId required for family keys" }, { status: 400 });
    }
    const { data: member } = await supabase.rpc("is_family_member", { p_family_id: familyId });
    if (!member) {
      return Response.json({ error: "Not allowed" }, { status: 403 });
    }

    const { data: mediaRows } = await supabase
      .from("media")
      .select("object_key")
      .eq("family_id", familyId)
      .in("object_key", familyKeys);

    const { data: children } = await supabase
      .from("children")
      .select("profile_image_key")
      .eq("family_id", familyId);

    const allowed = new Set<string>([
      ...(mediaRows ?? []).map((row) => row.object_key),
      ...(children ?? []).map((row) => row.profile_image_key).filter((key): key is string => Boolean(key)),
    ]);

    for (const key of familyKeys) {
      if (!allowed.has(key)) {
        return Response.json({ error: "Not allowed" }, { status: 403 });
      }
      urls[key] = await signViewUrl(key);
    }
  }

  if (userAvatarKeys.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("avatar_object_key")
      .eq("id", user.id);

    const allowed = new Set<string>(
      (profileRows ?? [])
        .map((row) => row.avatar_object_key)
        .filter((key): key is string => Boolean(key)),
    );

    for (const key of userAvatarKeys) {
      if (!allowed.has(key)) {
        return Response.json({ error: "Not allowed" }, { status: 403 });
      }
      urls[key] = await signViewUrl(key);
    }
  }

  return Response.json({ urls });
}
