import { timingSafeEqual } from "node:crypto";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { bucket, r2Client } from "@/lib/r2";
import { getSupabasePublicEnv } from "@/lib/supabase/public-env";
import { observe } from "@/lib/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CLOSER_READINESS_SECRET;
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  const headers = { "Cache-Control": "private, no-store" };
  if (!secret || secret.length < 32 || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return new Response(null, { status: 404, headers });
  }
  return observe("readiness", async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const { url, anonKey } = getSupabasePublicEnv();
      const [db] = await Promise.all([
        fetch(url + "/rest/v1/rpc/preview_invite", {
          method: "POST", cache: "no-store", signal: controller.signal,
          headers: { apikey: anonKey, "Content-Type": "application/json" },
          body: JSON.stringify({ p_token: "" }),
        }),
        r2Client().send(new ListObjectsV2Command({
          Bucket: bucket(), Prefix: "health/", MaxKeys: 1,
        }), { abortSignal: controller.signal }),
      ]);
      if (!db.ok) throw new Error("Dependency unavailable");
      const data = await db.json();
      if (!Array.isArray(data) || data.length) throw new Error("Unexpected probe result");
      return Response.json({ ready: true }, { headers });
    } catch {
      return Response.json({ ready: false }, { status: 503, headers });
    } finally {
      clearTimeout(timeout);
      controller.abort();
    }
  });
}
