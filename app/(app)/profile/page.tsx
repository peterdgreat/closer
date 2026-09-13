import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentFamily } from "@/lib/family";
import { ProfileScreen } from "@/components/ProfileScreen";

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const family = await getCurrentFamily();
  if (!family) redirect("/onboarding");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_object_key")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <ProfileScreen
      initialProfile={{
        userId: user.id,
        displayName: profile?.display_name ?? family.displayName,
        email: user.email,
        avatarObjectKey: profile?.avatar_object_key ?? null,
        role: family.role,
        relationship: family.relationship,
        familyName: family.familyName,
      }}
    />
  );
}
