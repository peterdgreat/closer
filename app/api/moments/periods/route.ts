import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const familyId = searchParams.get("familyId");
  const childId = searchParams.get("childId");
  if (!familyId || !childId) {
    return Response.json({ error: "Family and child are required" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("moments")
    .select("occurred_at")
    .eq("family_id", familyId)
    .eq("child_id", childId)
    .is("deleted_at", null)
    .order("occurred_at", { ascending: false });

  if (error) return Response.json({ error: error.message }, { status: 400 });

  const periods = new Map<string, { key: string; year: number; month: number; count: number }>();
  for (const row of data ?? []) {
    const date = new Date(row.occurred_at);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const current = periods.get(key);
    if (current) {
      current.count += 1;
    } else {
      periods.set(key, { key, year, month, count: 1 });
    }
  }

  return Response.json({ periods: [...periods.values()] });
}
