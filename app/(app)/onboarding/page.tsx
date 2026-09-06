import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFamily } from "@/lib/family";
import { OnboardingForm } from "@/components/OnboardingForm";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const family = await getCurrentFamily();
  if (family?.child) redirect("/home");

  return (
    <main className="px-5 py-8">
      <h1 className="text-3xl font-extrabold text-ink-900">Add your child</h1>
      <p className="mt-2 text-lg text-ink-700">
        This creates a private family space. Only people you invite can see photos and videos.
      </p>
      <p className="mt-3 text-lg text-ink-700">
        Were you invited by a parent? Open the invite link they sent you instead of creating a new
        family.
      </p>
      <OnboardingForm />
    </main>
  );
}
