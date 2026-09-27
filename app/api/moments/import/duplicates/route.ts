import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";

export const runtime = "nodejs";

const bodySchema = z.object({
  familyId: z.string().uuid(),
  childId: z.string().uuid(),
  hashes: z.array(z.string().regex(/^[0-9a-f]{64}$/)).min(1).max(200),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { familyId, childId, hashes } = parsed.data;

  const { data: member } = await supabase.rpc("is_family_member", { p_family_id: familyId });
  if (!member) return Response.json({ error: "Not allowed" }, { status: 403 });
  const { data: child } = await supabase
    .from("children")
    .select("id")
    .eq("id", childId)
    .eq("family_id", familyId)
    .maybeSingle();
  if (!child) return Response.json({ error: "Child not found in this family" }, { status: 404 });

  const uniqueHashes = [...new Set(hashes)];
  const { data: media, error: mediaError } = await supabase
    .from("media")
    .select("content_hash, moment_id")
    .eq("family_id", familyId)
    .eq("hash_algorithm", "sha256")
    .in("content_hash", uniqueHashes);
  if (mediaError) {
    if (mediaError.code === "42703" || mediaError.code === "PGRST204") {
      return Response.json({ error: "Exact duplicate checking needs database migration 0007_media_content_hash.sql." }, { status: 503 });
    }
    return Response.json({ error: "Could not check previous memories" }, { status: 400 });
  }

  const momentIds = [...new Set((media ?? []).map((row) => row.moment_id))];
  const { data: moments, error: momentError } = momentIds.length
    ? await supabase
      .from("moments")
      .select("id, occurred_at")
      .eq("family_id", familyId)
      .eq("child_id", childId)
      .is("deleted_at", null)
      .in("id", momentIds)
    : { data: [], error: null };
  if (momentError) return Response.json({ error: "Could not check previous memories" }, { status: 400 });

  const momentById = new Map((moments ?? []).map((moment) => [moment.id, moment]));
  const matches = new Map<string, { occurredAt: string; momentId: string }>();
  for (const row of media ?? []) {
    if (!row.content_hash) continue;
    const moment = momentById.get(row.moment_id);
    if (moment && !matches.has(row.content_hash)) {
      matches.set(row.content_hash, { occurredAt: moment.occurred_at, momentId: moment.id });
    }
  }

  return Response.json({ matches: Object.fromEntries(matches) });
}
