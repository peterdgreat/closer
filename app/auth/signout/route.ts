import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const url = new URL("/login", request.url);
  const response = NextResponse.redirect(url, { status: 303 });
  response.headers.set("Clear-Site-Data", '"cache", "storage"');
  return response;
}
