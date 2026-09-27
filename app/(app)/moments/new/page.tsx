import { redirect } from "next/navigation";
import { getCurrentFamily } from "@/lib/family";
import { NewMomentForm } from "@/components/NewMomentForm";
import Link from "next/link";
import { Images } from "lucide-react";

export default async function NewMomentPage() {
  const family = await getCurrentFamily();
  if (!family) redirect("/onboarding");
  if (!family.isParent) redirect("/home");
  if (!family.child) redirect("/onboarding");

  return (
    <main className="px-5 py-8">
      <h1 className="text-3xl font-extrabold text-ink-900">Add a memory</h1>
      <p className="mt-2 text-lg text-ink-700">
        Add photos or a short video to {family.child.name}&apos;s private gallery.
      </p>
      <Link href="/moments/import" className="mt-5 flex min-h-16 items-center justify-center gap-3 rounded-xl bg-forest-700 px-5 text-base font-extrabold text-white shadow-sm hover:bg-forest-800">
        <Images className="h-5 w-5" />Choose from Library
      </Link>
      <p className="mt-2 text-center text-sm text-ink-600">Select photos and videos together. We&apos;ll sort them into memories for {family.child.name}.</p>
      <NewMomentForm
        familyId={family.familyId}
        childId={family.child.id}
        childDateOfBirth={family.child.date_of_birth}
        childName={family.child.name}
      />
    </main>
  );
}
