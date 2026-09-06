import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { MAX_AVATAR_BYTES, UploadKind, validateUpload } from "@/lib/media";
import { buildObjectKey, signUploadUrl } from "@/lib/r2";
import { deleteR2Objects } from "@/lib/r2-cleanup";

export const runtime = "nodejs";

const MAX_NAME_LEN = 80;

const patchSchema = z
  .object({
    displayName: z.string().trim().min(1).max(MAX_NAME_LEN).optional(),
    avatar: z
      .object({
        mimeType: z.string(),
        size: z.number().int().positive().max(MAX_AVATAR_BYTES),
      })
      .nullable()
      .optional(),
  })
  .refine(
    (val) => val.displayName !== undefined || val.avatar !== undefined,
    { message: "At least one field must be provided" },
  );

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid profile update", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { displayName, avatar } = parsed.data;

  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_object_key")
    .eq("id", user.id)
    .maybeSingle();

  if (profileErr || !profile) {
    return Response.json(
      { error: profileErr?.message ?? "Profile not found" },
      { status: 404 },
    );
  }

  let newKey: string | undefined | null = undefined;
  if (avatar === null) {
    newKey = null; // explicit unset
  } else if (avatar) {
    const bad = validateUpload("user_avatar" as UploadKind, avatar.mimeType, avatar.size);
    if (bad) return Response.json({ error: bad }, { status: 400 });
    newKey = buildObjectKey({
      userId: user.id,
      kind: "user_avatar",
      mimeType: avatar.mimeType,
    });
  }

  const update: {
    display_name?: string;
    avatar_object_key?: string | null;
  } = {};
  if (displayName !== undefined) update.display_name = displayName;
  if (newKey !== undefined) update.avatar_object_key = newKey;

  const { data: updated, error: upErr } = await supabase
    .from("profiles")
    .update(update)
    .eq("id", user.id)
    .select("id, display_name, avatar_object_key")
    .single();

  if (upErr || !updated) {
    return Response.json({ error: upErr?.message ?? "Could not update profile" }, { status: 400 });
  }

  let signedUpload: { objectKey: string; uploadUrl: string } | null = null;
  if (newKey && typeof newKey === "string") {
    signedUpload = {
      objectKey: newKey,
      uploadUrl: await signUploadUrl(newKey, avatar!.mimeType),
    };
  }
  const oldKey = profile.avatar_object_key;
  const replaced =
    newKey !== undefined && oldKey && oldKey !== newKey ? oldKey : null;
  if (replaced) {
    void (async () => {
      try {
        const { count } = await supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("avatar_object_key", replaced);
        if ((count ?? 0) === 0) {
          await deleteR2Objects([replaced]);
        }
      } catch {
        // keep orphan; fine for MVP
      }
    })();
  }

  return Response.json({
    ok: true,
    profile: updated,
    signedUpload,
    oldReplaced: replaced,
  });
}
