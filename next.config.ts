import type { NextConfig } from "next";
import { loadEnvFileIfPresent } from "./lib/env-file";

// Next.js loads .env.development / .env.production, not .env.dev.
// Keep the repo's existing filenames as the source of truth.
if (process.env.NODE_ENV === "production") {
  loadEnvFileIfPresent(".env.production");
} else {
  loadEnvFileIfPresent(".env.dev");
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return ["/invite/:path*", "/login", "/auth/callback"].map((source) => ({
      source,
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }));
  },
  // Inline public vars so Edge middleware sees values loaded from .env.dev.
  env: {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL ?? "",
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  },
};

export default nextConfig;
