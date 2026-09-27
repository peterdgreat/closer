import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";

export const runtime = "nodejs";

const bodySchema = z.object({
  momentId: z.string().uuid(),
  items: z.array(z.object({
    mediaId: z.string().uuid(),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  })).min(1).max(9),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { momentId, items } = parsed.data;

  const { data: canEdit } = await supabase.rpc("can_edit_moment", { p_moment_id: momentId });
  if (!canEdit) return Response.json({ error: "You are not authorized to update this memory" }, { status: 403 });

  const ids = [...new Set(items.map(({ mediaId }) => mediaId))];
  if (ids.length !== items.length) return Response.json({ error: "Duplicate media entries" }, { status: 400 });

  const { data: rows, error: lookupError } = await supabase
    .from("media")
    .select("id")
    .eq("moment_id", momentId)
    .in("id", ids);
  if (lookupError) return Response.json({ error: "Could not verify uploaded media" }, { status: 400 });
  if ((rows ?? []).length !== ids.length) return Response.json({ error: "Media does not belong to this memory" }, { status: 403 });

  for (const item of items) {
    const { error } = await supabase
      .from("media")
      .update({ content_hash: item.contentHash, hash_algorithm: "sha256" })
      .eq("id", item.mediaId)
      .eq("moment_id", momentId);
    if (error) {
      if ((error.code === "42703" || error.code === "PGRST204") && error.message.includes("content_hash")) {
        return Response.json({ error: "Exact duplicate protection needs supabase/migrations/0007_media_content_hash.sql applied." }, { status: 503 });
      }
      return Response.json({ error: "Could not save duplicate protection" }, { status: 400 });
    }
  }

  return Response.json({ updated: items.length });
}