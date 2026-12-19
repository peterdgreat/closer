import { cookies } from "next/headers";
import { chooseMembership } from "./family-choice";
import { createClient } from "@/lib/supabase/server";
import type { FamilyRole } from "@/lib/database.types";

export type CurrentFamily = {
  familyId: string;
  familyName: string;
  role: FamilyRole;
  relationship: string;
  userId: string;
  displayName: string;
  isParent: boolean;
  child: {
    id: string;
    name: string;
    date_of_birth: string;
    profile_image_key: string | null;
  } | null;
};

export async function getCurrentFamily(): Promise<CurrentFamily | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name")
    .eq("id", user.id)
    .maybeSingle();

  const { data: memberships } = await supabase
    .from("family_members")
    .select("family_id, role, relationship")
    .eq("user_id", user.id);

  if (!memberships || memberships.length === 0) return null;

  const [owner, selected, childId] = (await cookies()).get("closer-space")?.value.split(".") ?? [];
  const preferred = chooseMembership(memberships, owner === user.id ? selected : undefined);

  const { data: familyRow } = await supabase
    .from("families")
    .select("name")
    .eq("id", preferred.family_id)
    .maybeSingle();

  const familyName = familyRow?.name;

  const { data: children } = await supabase
    .from("children")
    .select("id, name, date_of_birth, profile_image_key")
    .eq("family_id", preferred.family_id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  const child = children?.find(row => owner === user.id && row.id === childId) ?? children?.[0] ?? null;

  return {
    familyId: preferred.family_id,
    familyName: familyName ?? "Family",
    role: preferred.role,
    relationship: preferred.relationship,
    userId: user.id,
    displayName: profile?.display_name || user.email || "You",
    isParent: preferred.role === "parent",
    child,
  };
}
