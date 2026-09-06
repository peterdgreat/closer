/**
 * Project API URL from Supabase → Settings → API (Project URL).
 * Do not use the dashboard page URL itself.
 */
function isProjectApiUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.endsWith(".supabase.co");
  } catch {
    return false;
  }
}

export function getSupabasePublicEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Put them in .env.dev (local) or .env.production (build).",
    );
  }

  if (url.includes("supabase.com/dashboard") || !isProjectApiUrl(url)) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL must be the Project URL from Supabase Settings → API (https://<project-ref>.supabase.co), not the dashboard page URL.",
    );
  }

  return { url, anonKey };
}
