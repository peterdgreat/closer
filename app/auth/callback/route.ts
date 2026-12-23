import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authDestination } from "@/lib/auth-destination";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = authDestination(searchParams.get("next"));
  const retry = new URL("/login", origin);
  retry.search = new URLSearchParams({ error: "auth", next }).toString();

  if (code) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL(next, origin));
    } catch {
      // Keep provider details out of the retry URL.
    }
  }
  return NextResponse.redirect(retry);
}
