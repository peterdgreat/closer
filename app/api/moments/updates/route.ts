import { observe } from "@/lib/operations";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const querySchema = z.object({
  familyId: z.string().uuid(),
  childId: z.string().uuid(),
  since: z.string().datetime(),
});

export async function GET(request: Request) {
  return observe("timeline_poll", () => handle(request));
}

async function handle(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "Family, child, and date are required" }, { status: 400 });
  const { familyId, childId, since } = parsed.data;

  const { data: member, error: memberError } = await supabase.rpc("is_family_member", { p_family_id: familyId });
  if (memberError) return Response.json({ error: "Could not verify access" }, { status: 503 });
  if (!member) return Response.json({ error: "Not allowed" }, { status: 403 });

  const { data: child, error: childError } = await supabase
    .from("children")
    .select("id")
    .eq("id", childId)
    .eq("family_id", familyId)
    .maybeSingle();
  if (childError) return Response.json({ error: "Could not verify access" }, { status: 503 });
  if (!child) return Response.json({ error: "Child not found in this family" }, { status: 404 });

  const { count, error } = await supabase
    .from("moments")
    .select("id", { count: "exact", head: true })
    .eq("family_id", familyId)
    .eq("child_id", childId)
    .is("deleted_at", null)
    .gt("created_at", since);
  if (error) return Response.json({ error: "Could not check for new memories" }, { status: 400 });

  return Response.json({ count: count ?? 0 });
}