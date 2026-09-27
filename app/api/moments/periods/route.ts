import { createClient } from "@/lib/supabase/server";
import { countMediaByMemoryMonth } from "@/lib/memory-periods";

const PAGE_SIZE = 1000;
const MOMENT_ID_BATCH_SIZE = 200;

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

  const moments: { id: string; occurred_at: string }[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("moments")
      .select("id, occurred_at")
      .eq("family_id", familyId)
      .eq("child_id", childId)
      .is("deleted_at", null)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) return Response.json({ error: error.message }, { status: 400 });
    moments.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) break;
  }

  const media: { moment_id: string }[] = [];
  const momentIds = moments.map((moment) => moment.id);
  for (let batchStart = 0; batchStart < momentIds.length; batchStart += MOMENT_ID_BATCH_SIZE) {
    const batch = momentIds.slice(batchStart, batchStart + MOMENT_ID_BATCH_SIZE);
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("media")
        .select("moment_id")
        .eq("family_id", familyId)
        .in("moment_id", batch)
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) return Response.json({ error: error.message }, { status: 400 });
      media.push(...(data ?? []));
      if (!data || data.length < PAGE_SIZE) break;
    }
  }

  return Response.json({ periods: countMediaByMemoryMonth(moments, media) });
}
