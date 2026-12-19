import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { InviteRelationship } from "@/lib/database.types";
import { apiError, parseJson } from "@/lib/http";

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

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;

  const { data: parent, error: roleError } = await supabase.rpc("is_family_parent", {
    p_family_id: parsed.data.familyId,
  });
  if (roleError) return apiError("Could not verify membership", 503);
  if (!parent) return apiError("Only parents can invite relatives", 403);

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

  if (error?.code === "PT429") {
    return Response.json({ error: "Invitation limit reached. Try again in an hour." }, {
      status: 429,
      headers: { "Retry-After": "3600", "Cache-Control": "private, no-store" },
    });
  }
  if (error?.code === "42501") return apiError("Only parents can invite relatives", 403);
  if (error || !data) {
    return apiError("Could not create invite", 500);
  }

  return Response.json({ invite: data }, { headers: { "Cache-Control": "private, no-store" } });
}
