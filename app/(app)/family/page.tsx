import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFamily } from "@/lib/family";
import { FamilyManager } from "@/components/FamilyManager";

export default async function FamilyPage() {
  const family = await getCurrentFamily();
  if (!family) redirect("/onboarding");

  const supabase = await createClient();
  const { data: members } = await supabase
    .from("family_members")
    .select("id, user_id, role, relationship, created_at")
    .eq("family_id", family.familyId)
    .order("created_at", { ascending: true });

  const userIds = [...new Set((members ?? []).map((member) => member.user_id))];
  const { data: profiles } =
    userIds.length > 0
      ? await supabase.from("profiles").select("id, display_name").in("id", userIds)
      : { data: [] as { id: string; display_name: string }[] };

  const nameById = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));

  const rows =
    members?.map((member) => ({
      id: member.id,
      userId: member.user_id,
      role: member.role,
      relationship: member.relationship,
      displayName: nameById.get(member.user_id) || "Family member",
    })) ?? [];

  return (
    <main className="px-5 py-8">
      <h1 className="text-3xl font-extrabold text-ink-900">{family.familyName}</h1>
      <p className="mt-2 text-lg text-ink-700">
        {family.child ? `Private family space for ${family.child.name}.` : "Private family space."}
      </p>
      <FamilyManager
        familyId={family.familyId}
        childName={family.child?.name ?? null}
        isParent={family.isParent}
        currentUserId={family.userId}
        members={rows}
      />
    </main>
  );
}
