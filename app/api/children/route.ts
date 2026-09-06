import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { buildObjectKey, signUploadUrl } from "@/lib/r2";
import { MAX_IMAGE_BYTES, UploadKind, validateUpload } from "@/lib/media";
import { deleteR2Objects } from "@/lib/r2-cleanup";

export const runtime = "nodejs";

const bodySchema = z.object({
  childId: z.string().uuid(),
  familyId: z.string().uuid(),
  name: z.string().trim().min(1).max(60).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  profileImage: z
    .object({
      mimeType: z.string(),
      size: z.number().int().positive().max(MAX_IMAGE_BYTES),
      replace: z.boolean().optional(),
    })
    .nullish(),
});

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid child update", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { childId, familyId, name, dateOfBirth, profileImage } = parsed.data;

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) {
    return Response.json({ error: "Only parents can edit child profiles" }, { status: 403 });
  }

  const { data: existing, error: fetchErr } = await supabase
    .from("children")
    .select("id, family_id, profile_image_key")
    .eq("id", childId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return Response.json({ error: fetchErr?.message ?? "Child not found" }, { status: 404 });
  }
  if (existing.family_id !== familyId) {
    return Response.json({ error: "Child does not belong to this family" }, { status: 403 });
  }

  let newObjectKey: string | undefined | null = undefined;
  if (profileImage === null) {
    newObjectKey = null; // explicit null means "unset"
  } else if (profileImage) {
    const problem = validateUpload("child_avatar" as UploadKind, profileImage.mimeType, profileImage.size);
    if (problem) return Response.json({ error: problem }, { status: 400 });
    newObjectKey = buildObjectKey({
      familyId,
      kind: "child_avatar",
      mimeType: profileImage.mimeType,
    });
  }

  const update: {
    name?: string;
    date_of_birth?: string;
    profile_image_key?: string | null;
  } = {};
  if (name !== undefined) update.name = name;
  if (dateOfBirth !== undefined) update.date_of_birth = dateOfBirth;
  if (newObjectKey !== undefined) update.profile_image_key = newObjectKey;

  if (Object.keys(update).length === 0) {
    return Response.json({ ok: true, changes: [] });
  }

  const { error: updateErr, data: updated } = await supabase
    .from("children")
    .update(update)
    .eq("id", childId)
    .select("id, name, date_of_birth, profile_image_key")
    .single();

  if (updateErr || !updated) {
    return Response.json({ error: updateErr?.message ?? "Could not update child" }, { status: 400 });
  }

  // Schedule old R2 object for deletion if it was replaced and unreferenced.
  let signedUpload: { objectKey: string; uploadUrl: string } | null = null;
  if (newObjectKey && newObjectKey !== existing.profile_image_key) {
    signedUpload = {
      objectKey: newObjectKey,
      uploadUrl: await signUploadUrl(newObjectKey, profileImage!.mimeType),
    };
  }
  const oldKey = existing.profile_image_key;
  const oldWasReplaced = newObjectKey !== undefined && oldKey && oldKey !== newObjectKey;
  if (oldWasReplaced) {
    // Best-effort, backgrounded; don't fail the request.
    void (async () => {
      try {
        const { count } = await supabase
          .from("children")
          .select("id", { count: "exact", head: true })
          .eq("profile_image_key", oldKey!);
        if ((count ?? 0) === 0) {
          await deleteR2Objects([oldKey!]);
        }
      } catch {
        // Orphaned files are rare; scheduler can mop up later.
      }
    })();
  }

  return Response.json({
    ok: true,
    child: updated,
    signedUpload,
    oldReplaced: oldWasReplaced ? oldKey : null,
  });
}
