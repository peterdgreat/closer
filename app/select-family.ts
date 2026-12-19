"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

export async function selectFamily(familyId: string, childId?: string) {
  const uuid = z.string().uuid();
  if (!uuid.safeParse(familyId).success || (childId && !uuid.safeParse(childId).success)) return false;
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return false;
  const { data: member } = await db.rpc("is_family_member", { p_family_id: familyId });
  if (!member) return false;
  if (childId) {
    const { data } = await db.from("children").select("id").eq("family_id",familyId).eq("id",childId).maybeSingle();
    if (!data) return false;
  }
  (await cookies()).set("closer-space", [user.id,familyId,childId ?? ""].join("."), {
    path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production",
  });
  return true;
}
