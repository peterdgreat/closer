import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { InviteRelationship } from "@/lib/database.types";

const bodySchema = z.object({
  familyId: z.string().uuid(),
  relationship: z.enum(["grandma", "grandpa", "aunt", "uncle", "other"]),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Sign in required" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: "Invalid invite" }, { status: 400 });
  }

  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("invites")
    .insert({
      family_id: parsed.data.familyId,
      inviter_id: user.id,
      intended_relationship: parsed.data.relationship as InviteRelationship,
      token,
      expires_at: expiresAt,
    })
    .select("id, token, expires_at, intended_relationship")
    .single();

  if (error || !data) {
    return Response.json({ error: error?.message ?? "Could not create invite" }, { status: 403 });
  }

  return Response.json({ invite: data });
}
