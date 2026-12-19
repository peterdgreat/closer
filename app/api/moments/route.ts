import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { validateUpload } from "@/lib/media";
import { buildObjectKey, signUploadUrl, headObject } from "@/lib/r2";
import { parseJson } from "@/lib/http";
import { createUploadAuthorization, verifyUploadAuthorization } from "@/lib/upload-auth";
import { requireEnv } from "@/lib/env";

export const runtime = "nodejs";

const patchSchema = z.object({
  momentId: z.string().uuid(),
  caption: z.union([z.string().max(500), z.null()]).optional(),
  occurredAt: z.string().datetime().optional(),
  expected: z.string().nullable().optional(),
  addMedia: z
    .array(
      z.object({
        objectKey: z.string().max(512).optional(),
        authorization: z.string().max(200).optional(),
        kind: z.enum(["moment_image", "moment_video"]),
        mimeType: z.string(),
        size: z.number().int().positive(),
        contentHash: z.string().regex(/^[0-9a-f]{64}$/),
        hashAlgorithm: z.literal("sha256"),
      }),
    ).max(9)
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
    .select("id, family_id, child_id, caption, occurred_at, deleted_at, updated_at")
    .eq("id", momentId)
    .maybeSingle();
  if (mErr || !moment || moment.deleted_at) {
    return Response.json({ error: mErr?.message ?? "Moment not found" }, { status: 404 });
  }

  const files = addMedia ?? [];
  for (const file of files) {
    const problem = validateUpload(file.kind, file.mimeType, file.size);
    if (problem) return Response.json({ error: problem }, { status: 400 });
  }
  const familyId = moment.family_id;
  if (files.some(file => !file.objectKey)) {
    const signedUploads = [];
    for (const file of files) {
      const objectKey = buildObjectKey({ familyId, kind: file.kind, mimeType: file.mimeType });
      const { error } = await supabase.rpc("stage_memory_object", { p_family: familyId, p_key: objectKey });
      if (error) return Response.json({ error: "Could not stage this file" }, { status: 503 });
      const authorization = createUploadAuthorization({
        ...file, importId: momentId, familyId, objectKey,
      }, requireEnv("R2_SECRET_ACCESS_KEY"));
      signedUploads.push({ objectKey, authorization, uploadUrl: await signUploadUrl(objectKey, file.mimeType) });
    }
    return Response.json({ ok: true, signedUploads }, { headers: { "Cache-Control": "no-store" } });
  }
  for (const file of files) {
    const objectKey = file.objectKey!;
    const folder = file.kind === "moment_video" ? "videos" : "moments";
    if (!objectKey.startsWith(`families/${familyId}/${folder}/`) ||
        !verifyUploadAuthorization({ ...file, importId: momentId, familyId, objectKey },
          file.authorization ?? "", requireEnv("R2_SECRET_ACCESS_KEY"))) {
      return Response.json({ error: "Unauthorized file" }, { status: 403 });
    }
    const head = await headObject(objectKey).catch(() => null);
    if (!head || head.size !== file.size || head.contentType !== file.mimeType) {
      return Response.json({ error: "Could not verify replacement file" }, { status: 409 });
    }
  }
  const { error: editError } = await supabase.rpc("apply_memory_edit", {
    p_id: momentId, p_caption: caption === undefined ? moment.caption : caption,
    p_occurred: occurredAt ?? moment.occurred_at, p_remove: removeMediaIds ?? [],
    p_expected: parsed.data.expected === undefined ? moment.updated_at : parsed.data.expected,
    p_add: files.map(file => ({
      objectKey: file.objectKey, kind: file.kind === "moment_video" ? "video" : "image",
      mimeType: file.mimeType, size: file.size, contentHash: file.contentHash,
    })),
  });
  if (editError) {
    return Response.json({ error: "Could not apply edit. Refresh the memory and try again." },
      { status: editError.code === "PT409" ? 409 : 400 });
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

  // The soft-delete trigger enqueues storage cleanup in this transaction.
  return Response.json({ ok: true, softDeleted: true, scheduledR2Deletions: mediaRows?.length ?? 0 });
}
