"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function sendMagicLink(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setStatus(null);
    try {
      const supabase = createClient();
      const next = new URLSearchParams(window.location.search).get("next") ?? "/home";
      const { error: authError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        },
      });
      if (authError) throw authError;
      setStatus("Check your email for a sign-in link. You can close this page.");
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Could not send sign-in link");
    } finally {
      setPending(false);
    }
  }

  async function signInWithGoogle() {
    setPending(true);
    setError(null);
    try {
      const supabase = createClient();
      const next = new URLSearchParams(window.location.search).get("next") ?? "/home";
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        },
      });
      if (authError) throw authError;
    } catch (authError) {
      setPending(false);
      setError(authError instanceof Error ? authError.message : "Could not start Google sign-in");
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <h1 className="text-3xl font-extrabold text-ink-900">Sign in to Closer</h1>
      <p className="mt-2 text-lg text-ink-700">
        Use Google or a sign-in link sent to your email. No password needed.
      </p>

      <button type="button" className="btn-primary mt-8 w-full" onClick={signInWithGoogle} disabled={pending}>
        Continue with Google
      </button>

      <div className="my-8 flex items-center gap-3 text-ink-700" role="separator">
        <span className="h-px flex-1 bg-cream-200" />
        <span className="text-sm font-semibold">or email</span>
        <span className="h-px flex-1 bg-cream-200" />
      </div>

      <form onSubmit={sendMagicLink} className="space-y-4">
        <div>
          <label htmlFor="email" className="label">
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="field"
            placeholder="you@example.com"
          />
        </div>
        <button type="submit" className="btn-secondary w-full" disabled={pending}>
          {pending ? "Sending…" : "Email me a sign-in link"}
        </button>
      </form>

      {status ? (
        <p className="mt-6 rounded-2xl bg-white p-4 text-lg text-forest-800" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="mt-6 rounded-2xl bg-red-50 p-4 text-lg text-clay-600" role="alert">
          {error}
        </p>
      ) : null}
    </main>
  );
}
