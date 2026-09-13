import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { getSupabasePublicEnv } from "@/lib/supabase/public-env";

export async function createClient() {
  const { url, anonKey } = getSupabasePublicEnv();

  let cookieStore:
    | { getAll: () => Array<{ name: string; value: string; options?: Record<string, unknown> }>; set: (name: string, value: string, options?: Record<string, unknown>) => void }
    | undefined;

  try {
    const headersModule = await import("next/headers");
    const cookiesFn = headersModule.cookies;
    if (typeof cookiesFn === "function") {
      const resolved = await cookiesFn();
      cookieStore = {
        getAll: () => resolved.getAll(),
        set: (name: string, value: string, options?: Record<string, unknown>) => {
          resolved.set(name, value, options as never);
        },
      };
    }
  } catch {
    // Ignore; some non-request contexts won't have a cookie store.
  }

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore?.getAll() ?? [];
      },
      setAll(cookiesToSet) {
        if (!cookieStore) return;
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options as Record<string, unknown> | undefined);
          });
        } catch {
          // Called from a Server Component; middleware already refreshed the session.
        }
      },
    },
  });
}
