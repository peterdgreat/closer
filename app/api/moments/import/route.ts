import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";
import { mediaKindFromUpload, validateUpload } from "@/lib/media";
import { deleteR2Objects } from "@/lib/r2-cleanup";
import { occurredAtValidationMessage, validateOccurredAt } from "@/lib/age";
import { verifyUploadAuthorization } from "@/lib/upload-auth";
import { requireEnv } from "@/lib/env";
import { mediaPosterKey } from "@/lib/media-variants";

export const runtime = "nodejs";

const itemSchema = z.object({
  objectKey: z.string().min(1).max(512),
  kind: z.enum(["moment_image", "moment_video"]),
  mimeType: z.string(),
  size: z.number().int().positive(),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  hashAlgorithm: z.literal("sha256"),
  authorization: z.string().min(20).max(200),
  placeholderDataUrl: z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).max(5000).optional(),
});

const bodySchema = z.object({
  importId: z.string().uuid(),
  familyId: z.string().uuid(),
  childId: z.string().uuid(),
  occurredAt: z.string().datetime(),
  caption: z.string().max(500).optional(),
  items: z.array(itemSchema).min(1).max(9),
});

async function cleanupUnattachedObjects(
  supabase: Awaited<ReturnType<typeof createClient>>,
  familyId: string,
  objectKeys: string[],
) {
  const { data: linked, error } = await supabase
    .from("media")
    .select("object_key")
    .eq("family_id", familyId)
    .in("object_key", objectKeys);
  if (error) return;
  const linkedKeys = new Set((linked ?? []).map((row) => row.object_key));
  const candidates = objectKeys
    .filter((key) => !linkedKeys.has(key))
    .flatMap((key) => key.includes("/videos/")
      ? [key, mediaPosterKey(key)]
      : [key, `${key.replace(/\.[^/.]+$/, "")}-thumbnail.jpg`, `${key.replace(/\.[^/.]+$/, "")}-display.jpg`]);
  await deleteR2Objects(candidates);
}

function importMigrationMissing(error: { code?: string; message?: string }): boolean {
  return (error.code === "42703" || error.code === "PGRST204")
    && (error.message ?? "").includes("import_id");
}

function fingerprintMigrationMissing(error: { code?: string; message?: string }): boolean {
  return (error.code === "42703" || error.code === "PGRST204")
    && (error.message ?? "").includes("content_hash");
}

const MIGRATION_REQUIRED =
  "Memory Inbox needs a database update. Apply supabase/migrations/0006_moment_child_family_guard.sql, then try again.";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { importId, familyId, childId, occurredAt, caption, items } = parsed.data;

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) return Response.json({ error: "Only parents can add memories" }, { status: 403 });

  const { data: child } = await supabase
    .from("children")
    .select("id, family_id, date_of_birth")
    .eq("id", childId)
    .eq("family_id", familyId)
    .maybeSingle();
  if (!child) return Response.json({ error: "Child not found in this family" }, { status: 404 });

  const date = new Date(occurredAt);
  const validation = validateOccurredAt({ occurredAt: date, childDateOfBirth: child.date_of_birth });
  if (!validation.ok) {
    return Response.json({ error: occurredAtValidationMessage(validation) }, { status: 400 });
  }

  for (const item of items) {
    const expectedPrefix = item.kind === "moment_video" ? "videos" : "moments";
    if (!item.objectKey.startsWith(`families/${familyId}/${expectedPrefix}/`)) {
      return Response.json({ error: "Invalid media selection" }, { status: 400 });
    }
    const problem = validateUpload(item.kind, item.mimeType, item.size);
    if (problem) return Response.json({ error: problem }, { status: 400 });
    const authorized = verifyUploadAuthorization({
      importId,
      familyId,
      objectKey: item.objectKey,
      mimeType: item.mimeType,
      size: item.size,
      contentHash: item.contentHash,
      hashAlgorithm: item.hashAlgorithm,
    }, item.authorization, requireEnv("R2_SECRET_ACCESS_KEY"));
    if (!authorized) return Response.json({ error: "This upload is not authorized for the selected memory" }, { status: 403 });
  }

  const { data: existing, error: existingError } = await supabase
    .from("moments")
    .select("id, family_id, child_id")
    .eq("import_id", importId)
    .maybeSingle();
  if (existingError) {
    if (importMigrationMissing(existingError)) {
      return Response.json({ error: MIGRATION_REQUIRED }, { status: 503 });
    }
    return Response.json({ error: "Could not verify this import" }, { status: 400 });
  }
  if (existing) {
    if (existing.family_id !== familyId || existing.child_id !== childId) {
      return Response.json({ error: "Import does not match this memory" }, { status: 409 });
    }
    await cleanupUnattachedObjects(supabase, familyId, items.map(({ objectKey }) => objectKey));
    return Response.json({ momentId: existing.id });
  }

  const objectKeys = items.map(({ objectKey }) => objectKey);
  const { data: reusedKeys, error: reusedError } = await supabase
    .from("media")
    .select("object_key")
    .eq("family_id", familyId)
    .in("object_key", objectKeys);
  if (reusedError) return Response.json({ error: "Could not verify selected media" }, { status: 400 });
  if (reusedKeys?.length) {
    return Response.json({ error: "One or more files are already attached to a memory" }, { status: 409 });
  }

  const { data: moment, error: momentError } = await supabase
    .from("moments")
    .insert({
      family_id: familyId,
      child_id: childId,
      creator_id: user.id,
      caption: caption?.trim() || null,
      occurred_at: date.toISOString(),
      import_id: importId,
    })
    .select("id")
    .single();

  if (momentError || !moment) {
    if (momentError && importMigrationMissing(momentError)) {
      return Response.json({ error: MIGRATION_REQUIRED }, { status: 503 });
    }
    const { data: committed } = await supabase
      .from("moments")
      .select("id, family_id, child_id")
      .eq("import_id", importId)
      .maybeSingle();
    if (committed?.family_id === familyId && committed.child_id === childId) {
      await cleanupUnattachedObjects(supabase, familyId, objectKeys);
      return Response.json({ momentId: committed.id });
    }
    await cleanupUnattachedObjects(supabase, familyId, objectKeys);
    return Response.json({ error: momentError?.message ?? "Could not save this memory" }, { status: 400 });
  }

  const { error: mediaError } = await supabase.from("media").insert(items.map((item, index) => ({
    moment_id: moment.id,
    family_id: familyId,
    object_key: item.objectKey,
    kind: mediaKindFromUpload(item.kind),
    mime_type: item.mimeType,
    byte_size: item.size,
    sort_order: index,
    content_hash: item.contentHash,
    hash_algorithm: item.hashAlgorithm,
    placeholder_data_url: item.placeholderDataUrl ?? null,
  })));

  if (mediaError) {
    await supabase.from("moments").delete().eq("id", moment.id);
    await cleanupUnattachedObjects(supabase, familyId, objectKeys);
    if (fingerprintMigrationMissing(mediaError)) {
      return Response.json({ error: "Exact duplicate protection needs supabase/migrations/0007_media_content_hash.sql applied." }, { status: 503 });
    }
    return Response.json({ error: mediaError.message }, { status: 400 });
  }

  return Response.json({ momentId: moment.id });
}