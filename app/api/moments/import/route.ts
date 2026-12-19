import { observe } from "@/lib/operations";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";
import { mediaKindFromUpload, validateUpload } from "@/lib/media";
import { headObject } from "@/lib/r2";
import { occurredAtValidationMessage, validateOccurredAt } from "@/lib/age";
import { verifyUploadAuthorization } from "@/lib/upload-auth";
import { requireEnv } from "@/lib/env";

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

export async function POST(request: Request) {
  return observe("memory_finalize", () => handle(request));
}

async function handle(request: Request) {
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

  const videos = items.filter(item => item.kind === "moment_video").length;
  if (videos > 1 || items.length - videos > 8 || new Set(items.map(i => i.objectKey)).size !== items.length) {
    return Response.json({ error: "Invalid media selection" }, { status: 400 });
  }

  // Check originals only after authenticating the entire batch. Never delete
  // R2 objects on an ambiguous response: another request may have committed.
  try {
    const originals = await Promise.all(items.map(item => headObject(item.objectKey)));
    if (originals.some((head, i) => head.size !== items[i].size || head.contentType !== items[i].mimeType)) {
      return Response.json({ error: "Uploaded media does not match this import" }, { status: 409 });
    }
  } catch {
    return Response.json({ error: "Could not verify uploaded files. Please retry." }, { status: 503 });
  }

  const { data: momentId, error } = await supabase.rpc("finalize_memory_import", {
    p_import: importId, p_family: familyId, p_child: childId,
    p_occurred: date.toISOString(), p_caption: caption?.trim() || null,
    p_items: items.map(item => ({
      object_key: item.objectKey, kind: mediaKindFromUpload(item.kind),
      mime_type: item.mimeType, byte_size: item.size, content_hash: item.contentHash,
      placeholder_data_url: item.placeholderDataUrl ?? null,
    })),
  });
  if (error?.code === "PT409" || error?.code === "23505") {
    return Response.json({ error: "Import conflicts with an existing memory" }, { status: 409 });
  }
  if (error?.code === "42501") return Response.json({ error: "Access denied" }, { status: 403 });
  if (error || !momentId) {
    return Response.json({ error: "Could not complete this import. Please retry." }, { status: 503 });
  }
  return Response.json({ momentId });
}
