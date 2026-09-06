import { redirect } from "next/navigation";
import { getCurrentFamily } from "@/lib/family";
import { NewMomentForm } from "@/components/NewMomentForm";

export default async function NewMomentPage() {
  const family = await getCurrentFamily();
  if (!family) redirect("/onboarding");
  if (!family.isParent) redirect("/home");
  if (!family.child) redirect("/onboarding");

  return (
    <main className="px-5 py-8">
      <h1 className="text-3xl font-extrabold text-ink-900">Add a moment</h1>
      <p className="mt-2 text-lg text-ink-700">
        Share photos or a short video with {family.child.name}&apos;s family.
      </p>
      <NewMomentForm
        familyId={family.familyId}
        childId={family.child.id}
        childDateOfBirth={family.child.date_of_birth}
        childName={family.child.name}
      />
    </main>
  );
}
