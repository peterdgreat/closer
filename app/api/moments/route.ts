import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { MAX_IMAGES_PER_MOMENT, MAX_VIDEOS_PER_MOMENT, UploadKind, validateUpload } from "@/lib/media";
import { buildObjectKey, signUploadUrl } from "@/lib/r2";
import { deleteR2Objects } from "@/lib/r2-cleanup";
import { parseJson } from "@/lib/http";
import { mediaPosterKey } from "@/lib/media-variants";

export const runtime = "nodejs";

const patchSchema = z.object({
  momentId: z.string().uuid(),
  caption: z.union([z.string().max(500), z.null()]).optional(),
  occurredAt: z.string().optional(), // ISO datetime
  addMedia: z
    .array(
      z.object({
        kind: z.enum(["moment_image", "moment_video"]),
        mimeType: z.string(),
        size: z.number().int().positive(),
        contentHash: z.string().regex(/^[0-9a-f]{64}$/),
        hashAlgorithm: z.literal("sha256"),
      }),
    )
    .optional(),
  removeMediaIds: z.array(z.string().uuid()).optional(),
});

const deleteSchema = z.object({
  momentId: z.string().uuid(),
});

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, patchSchema);
  if ("response" in parsed) return parsed.response;

  const { momentId, caption, occurredAt, addMedia, removeMediaIds } = parsed.data;

  const { data: canEdit } = await supabase.rpc("can_edit_moment", { p_moment_id: momentId });
  if (!canEdit) {
    return Response.json(
      { error: "You are not authorized to edit this memory" },
      { status: 403 },
    );
  }

  const { data: moment, error: mErr } = await supabase
    .from("moments")
    .select("id, family_id, child_id, caption, occurred_at, deleted_at")
    .eq("id", momentId)
    .maybeSingle();
  if (mErr || !moment || moment.deleted_at) {
    return Response.json({ error: mErr?.message ?? "Moment not found" }, { status: 404 });
  }

  // --- caption + occurred_at update
  const update: {
    caption?: string | null;
    occurred_at?: string;
  } = {};
  if (caption !== undefined) update.caption = caption && caption.length > 0 ? caption : null;
  if (occurredAt !== undefined) update.occurred_at = occurredAt;

  let updateErr: unknown = null;
  if (Object.keys(update).length > 0) {
    const { error } = await supabase
      .from("moments")
      .update(update)
      .eq("id", momentId);
    updateErr = error;
  }
  if (updateErr) {
    return Response.json({ error: (updateErr as Error).message ?? "Could not update moment" }, { status: 400 });
  }

  // --- remove media
  const removedKeys: string[] = [];
  if (removeMediaIds && removeMediaIds.length > 0) {
    const { data: toRemove, error: listErr } = await supabase
      .from("media")
      .select("id, object_key, moment_id, kind")
      .in("id", removeMediaIds)
      .eq("moment_id", momentId);
    if (listErr) return Response.json({ error: listErr.message }, { status: 400 });
    if (toRemove && toRemove.length > 0) {
      const keys = toRemove.map((m) => m.object_key);
      const { error: delErr } = await supabase
        .from("media")
        .delete()
        .in("id", toRemove.map((m) => m.id));
      if (delErr) return Response.json({ error: delErr.message }, { status: 400 });
      removedKeys.push(...keys.flatMap((key, index) => toRemove[index]?.kind === "video" ? [key, mediaPosterKey(key)] : [key]));
      // Best effort R2 cleanup in background
      void deleteR2Objects(removedKeys).catch(() => {});
    }
  }

  // --- add media
  const signedUploads: {
    objectKey: string;
    uploadUrl: string;
    kind: "image" | "video";
    mimeType: string;
    size: number;
  }[] = [];
  if (addMedia && addMedia.length > 0) {
    // count current media
    const { count: current } = await supabase
      .from("media")
      .select("*", { count: "exact", head: true })
      .eq("moment_id", momentId);
    const existingCount = current ?? 0;
    const addingImages = addMedia.filter((m) => m.kind === "moment_image").length;
    const addingVideos = addMedia.filter((m) => m.kind === "moment_video").length;
    const existingImages = (
      await supabase
        .from("media")
        .select("kind")
        .eq("moment_id", momentId)
        .eq("kind", "image")
    ).data?.length ?? 0;
    const existingVideos = (
      await supabase
        .from("media")
        .select("kind")
        .eq("moment_id", momentId)
        .eq("kind", "video")
    ).data?.length ?? 0;

    if (existingImages + addingImages > MAX_IMAGES_PER_MOMENT) {
      return Response.json(
        { error: `Maximum ${MAX_IMAGES_PER_MOMENT} photos per memory.` },
        { status: 400 },
      );
    }
    if (existingVideos + addingVideos > MAX_VIDEOS_PER_MOMENT) {
      return Response.json(
        { error: `Maximum ${MAX_VIDEOS_PER_MOMENT} video per memory.` },
        { status: 400 },
      );
    }
    if (existingCount + addMedia.length > 20) {
      return Response.json({ error: "Too many media items." }, { status: 400 });
    }

    for (const file of addMedia) {
      const problem = validateUpload(file.kind as UploadKind, file.mimeType, file.size);
      if (problem) return Response.json({ error: problem }, { status: 400 });
    }

    const rowsToInsert: {
      moment_id: string;
      family_id: string;
      object_key: string;
      kind: "image" | "video";
      mime_type: string;
      byte_size: number;
      sort_order: number;
      content_hash: string;
      hash_algorithm: "sha256";
    }[] = [];
    let nextSort = existingCount;

    for (const file of addMedia) {
      const objectKey = buildObjectKey({
        familyId: moment.family_id,
        kind: file.kind as UploadKind,
        mimeType: file.mimeType,
      });
      const uploadUrl = await signUploadUrl(objectKey, file.mimeType);
      signedUploads.push({
        objectKey,
        uploadUrl,
        kind: file.kind === "moment_video" ? "video" : "image",
        mimeType: file.mimeType,
        size: file.size,
      });
      rowsToInsert.push({
        moment_id: momentId,
        family_id: moment.family_id,
        object_key: objectKey,
        kind: file.kind === "moment_video" ? "video" : "image",
        mime_type: file.mimeType,
        byte_size: file.size,
        sort_order: nextSort++,
        content_hash: file.contentHash,
        hash_algorithm: file.hashAlgorithm,
      });
    }
    if (rowsToInsert.length > 0) {
      const { error: insErr } = await supabase.from("media").insert(rowsToInsert);
      if (insErr) return Response.json({ error: insErr.message }, { status: 400 });
    }
  }

  // return refreshed moment + media
  const [
    { data: fresh },
    { data: media },
  ] = await Promise.all([
    supabase
      .from("moments")
      .select("id, caption, occurred_at, created_at, updated_at")
      .eq("id", momentId)
      .single(),
    supabase
      .from("media")
      .select("id, object_key, kind, mime_type, byte_size, sort_order, placeholder_data_url")
      .eq("moment_id", momentId)
      .order("sort_order"),
  ]);

  return Response.json({
    ok: true,
    moment: fresh,
    media,
    signedUploads,
    removedKeys,
  });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const url = new URL(request.url);
  let momentId = url.searchParams.get("momentId");
  if (!momentId) {
    try {
      const body = await request.json();
      const parsed = deleteSchema.safeParse(body);
      if (parsed.success) momentId = parsed.data.momentId;
    } catch {
      // fall through
    }
  }
  if (!momentId) {
    return Response.json({ error: "momentId is required" }, { status: 400 });
  }

  const { data: canEdit } = await supabase.rpc("can_edit_moment", { p_moment_id: momentId });
  if (!canEdit) {
    return Response.json(
      { error: "You are not authorized to delete this memory" },
      { status: 403 },
    );
  }

  // Collect media keys BEFORE soft-deleting so we can clean up R2 objects afterwards.
  const { data: mediaRows, error: mediaErr } = await supabase
    .from("media")
    .select("object_key")
    .eq("moment_id", momentId);
  if (mediaErr) return Response.json({ error: mediaErr.message }, { status: 400 });

  const { data: softDeleted, error: softDelErr } = await supabase
    .from("moments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", momentId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (softDelErr) {
    return Response.json({ error: softDelErr.message }, { status: 400 });
  }
  if (!softDeleted) {
    return Response.json({ error: "Moment not found" }, { status: 404 });
  }

  // Best-effort: remove R2 media in the background. Comments + reactions + media
  // rows remain attached to the soft-deleted moment in case of recovery; R2 files
  // are the expensive/unrecoverable-for-privacy part so we clean them sooner.
  const keys = (mediaRows ?? []).map((m) => m.object_key);
  void deleteR2Objects(keys).catch(() => {});

  return Response.json({ ok: true, softDeleted: true, scheduledR2Deletions: keys.length });
}
