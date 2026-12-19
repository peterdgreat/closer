import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseJson } from "@/lib/http";

export const runtime = "nodejs";

const bodySchema = z.object({
  familyId: z.string().uuid(),
  objectKeys: z.array(z.string().min(8).max(512)).min(1).max(100),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });

  const parsed = await parseJson(request, bodySchema);
  if ("response" in parsed) return parsed.response;
  const { familyId, objectKeys } = parsed.data;

  const { data: parent } = await supabase.rpc("is_family_parent", { p_family_id: familyId });
  if (!parent) return Response.json({ error: "Only parents can manage family uploads" }, { status: 403 });

  if (objectKeys.some((key) =>
    !key.startsWith(`families/${familyId}/moments/`)
    && !key.startsWith(`families/${familyId}/videos/`)
  )) {
    return Response.json({ error: "Invalid upload selection" }, { status: 400 });
  }

  // The staging ledger owns expiry. A client-side timeout cannot determine
  // whether a concurrent finalization is still committing this object.
  return Response.json({ removed: 0, deferred: true }, { status: 202 });
}
