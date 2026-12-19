import { observe } from "@/lib/operations";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ensureImageVariant, headObject, createViewSigner } from "@/lib/r2";
import { parseJson } from "@/lib/http";
import { isVideoObjectKey, mediaPosterKey, mediaVariantKey, stripVariantSuffix } from "@/lib/media-variants";

const bodySchema = z.object({
  familyId: z.string().uuid().optional(),
  purpose: z.enum(["original", "thumbnail", "display"]).optional().default("original"),
  objectKeys: z.array(z.string().min(8).max(512)).min(1).max(40),
});

export const runtime = "nodejs";

async function mapWithConcurrency<T>(items: string[], worker: (item: string) => Promise<T>, limit: number): Promise<T[]> {
  const results: T[] = [];
  let nextIndex = 0;
  async function consume() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => consume()));
  return results;
}

async function requestedVariantKey(originalKey: string, purpose: "original" | "thumbnail" | "display"): Promise<string> {
  if (purpose === "original") return originalKey;
  if (isVideoObjectKey(originalKey)) return purpose === "thumbnail" ? mediaPosterKey(originalKey) : originalKey;
  return mediaVariantKey(originalKey, purpose);
}

async function ensureRequestedVariant(
  originalKey: string,
  variantKey: string,
  purpose: "thumbnail" | "display",
): Promise<boolean> {
  if (purpose === "thumbnail") {
    try {
      await headObject(variantKey);
      return true;
    } catch {
      return false;
    }
  }
  if (isVideoObjectKey(originalKey)) {
    try {
      await headObject(variantKey);
      return true;
    } catch {
      return false;
    }
  }
  return ensureImageVariant(originalKey, variantKey, purpose);
}

export async function POST(request: Request) {
  return observe("media_sign", () => handle(request));
}

async function handle(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Sign in required" }, { status: 401 });
  }

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;

  const { familyId, objectKeys, purpose } = parsed.data;
  const signViewUrl = createViewSigner();
  const urls: Record<string, string> = {};

  const familyPrefix = familyId ? `families/${familyId}/` : null;
  const userAvatarPrefix = `users/${user.id}/avatars/`;

  const familyKeys: string[] = [];
  const userAvatarKeys: string[] = [];

  for (const key of objectKeys) {
    const normalizedKey = stripVariantSuffix(key);
    if (familyPrefix && normalizedKey.startsWith(familyPrefix)) {
      familyKeys.push(key);
    } else if (normalizedKey.startsWith(userAvatarPrefix)) {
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

    const originalKeys = familyKeys.map((key) => stripVariantSuffix(key));
    const { data: mediaRows, error: mediaError } = await supabase
      .from("media")
      .select("object_key, moments!inner(id)")
      .eq("moments.family_id", familyId)
      .is("moments.deleted_at", null)
      .eq("family_id", familyId)
      .in("object_key", originalKeys);

    const { data: children, error: childError } = await supabase
      .from("children")
      .select("profile_image_key")
      .eq("family_id", familyId);

    if (mediaError || childError) {
      return Response.json({ error: "Could not verify media access" }, { status: 503 });
    }

    // A child profile reference must never authorize a memory object.
    const allowed = new Set<string>([
      ...(mediaRows ?? []).map((row) => row.object_key)
        .filter((key) => key.startsWith(`${familyPrefix}moments/`) || key.startsWith(`${familyPrefix}videos/`)),
      ...(children ?? []).map((row) => row.profile_image_key).filter((key): key is string =>
        !!key && key.startsWith(`families/${familyId}/children/`)),
    ]);

    if (familyKeys.some((key) => !allowed.has(stripVariantSuffix(key)))) {
      return Response.json({ error: "Not allowed" }, { status: 403 });
    }

    await mapWithConcurrency(familyKeys, async (key) => {
      const originalKey = stripVariantSuffix(key);
      const variantKey = await requestedVariantKey(originalKey, purpose);
      const variantReady = purpose !== "original"
        ? await ensureRequestedVariant(originalKey, variantKey, purpose)
        : true;
      if (variantReady || purpose === "original" || !isVideoObjectKey(originalKey)) {
        urls[originalKey] = await signViewUrl(variantReady ? variantKey : originalKey);
      }
    }, 4);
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

    if (userAvatarKeys.some((key) => !allowed.has(stripVariantSuffix(key)))) {
      return Response.json({ error: "Not allowed" }, { status: 403 });
    }

    await mapWithConcurrency(userAvatarKeys, async (key) => {
      const originalKey = stripVariantSuffix(key);
      const variantKey = await requestedVariantKey(originalKey, purpose);
      const variantReady = purpose !== "original"
        ? await ensureRequestedVariant(originalKey, variantKey, purpose)
        : true;
      if (variantReady || purpose === "original" || !isVideoObjectKey(originalKey)) {
        urls[originalKey] = await signViewUrl(variantReady ? variantKey : originalKey);
      }
    }, 4);
  }

  return Response.json({ urls }, { headers: { "Cache-Control": "private, no-store" } });
}
