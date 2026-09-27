import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";

export const runtime = "nodejs";

const bodySchema = z.object({
  familyId: z.string().uuid(),
  childId: z.string().uuid(),
  items: z.array(z.object({
    size: z.number().int().positive(),
    mimeType: z.string(),
    occurredAt: z.string().datetime(),
  })).min(1).max(200),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { familyId, childId, items } = parsed.data;

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) return Response.json({ error: "Only parents can import memories" }, { status: 403 });
  const { data: child } = await supabase
    .from("children")
    .select("id")
    .eq("id", childId)
    .eq("family_id", familyId)
    .maybeSingle();
  if (!child) return Response.json({ error: "Child not found in this family" }, { status: 404 });

  const sizes = [...new Set(items.map((item) => item.size))];
  const { data: candidates, error: mediaError } = await supabase
    .from("media")
    .select("byte_size, mime_type, moment_id")
    .eq("family_id", familyId)
    .in("byte_size", sizes);
  if (mediaError) return Response.json({ error: "Could not check previous memories" }, { status: 400 });

  const momentIds = [...new Set((candidates ?? []).map((candidate) => candidate.moment_id))];
  const { data: moments, error: momentError } = momentIds.length
    ? await supabase.from("moments").select("id, child_id, occurred_at").eq("family_id", familyId).eq("child_id", childId).in("id", momentIds).is("deleted_at", null)
    : { data: [], error: null };
  if (momentError) return Response.json({ error: "Could not check previous memories" }, { status: 400 });

  const momentById = new Map((moments ?? []).map((moment) => [moment.id, moment]));
  const matches = items.flatMap((item, index) => {
    const captured = new Date(item.occurredAt).getTime();
    const candidate = (candidates ?? []).find((media) => {
      if (Number(media.byte_size) !== item.size || media.mime_type !== item.mimeType) return false;
      const moment = momentById.get(media.moment_id);
      return moment && Math.abs(new Date(moment.occurred_at).getTime() - captured) <= 36 * 60 * 60 * 1000;
    });
    const moment = candidate ? momentById.get(candidate.moment_id) : null;
    return moment ? [{ index, occurredAt: moment.occurred_at }] : [];
  });

  return Response.json({ matches });
}