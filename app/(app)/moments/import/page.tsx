import { redirect } from "next/navigation";
import { getCurrentFamily } from "@/lib/family";
import { createClient } from "@/lib/supabase/server";
import { MemoryInbox } from "@/components/MemoryInbox";

export default async function MemoryImportPage() {
  const family = await getCurrentFamily();
  if (!family) redirect("/onboarding");
  if (!family.isParent) redirect("/home");
  if (!family.child) redirect("/onboarding");

  const supabase = await createClient();
  const { data: latest } = await supabase
    .from("moments")
    .select("occurred_at")
    .eq("family_id", family.familyId)
    .eq("child_id", family.child.id)
    .is("deleted_at", null)
    .order("occurred_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <main className="px-5 py-7 pb-36">
      <MemoryInbox
        familyId={family.familyId}
        childId={family.child.id}
        childName={family.child.name}
        childDateOfBirth={family.child.date_of_birth}
        lastMemoryAt={latest?.occurred_at ?? null}
      />
    </main>
  );
}