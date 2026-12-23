"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { callbackUrl } from "@/lib/auth-destination";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"email" | "google" | null>(null);
  const [emailFailed, setEmailFailed] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("error") === "auth") {
      setError("Sign-in didn’t finish. Try Google or request a new email link.");
    }
    function resume(event: PageTransitionEvent) {
      if (event.persisted) {
        busy.current = false;
        setPending(null);
      }
    }
    window.addEventListener("pageshow", resume);
    return () => window.removeEventListener("pageshow", resume);
  }, []);

  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), 60_000);
    return () => window.clearTimeout(timer);
  }, [status]);

  function begin(method: "email" | "google") {
    if (busy.current) return false;
    busy.current = true;
    setPending(method);
    setEmailFailed(false);
    setError(null);
    setStatus(null);
    return true;
  }

  async function sendMagicLink(event: FormEvent) {
    event.preventDefault();
    if (status || !begin("email")) return;
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: callbackUrl(),
        },
      });
      if (authError) throw authError;
      setStatus("Check your email and open the link in this browser. You can request another link in a minute.");
    } catch {
      setEmailFailed(true);
      setError("We couldn’t send the link. Check your email address and try again.");
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  async function signInWithGoogle() {
    if (!begin("google")) return;
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl(),
        },
      });
      if (authError) throw authError;
    } catch {
      busy.current = false;
      setPending(null);
      setError("Google sign-in couldn’t start. Try again or use email.");
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <h1 className="text-3xl font-extrabold text-ink-900">Sign in to Closer</h1>
      <p className="mt-2 text-lg text-ink-700">
        Use Google or a sign-in link sent to your email. No password needed.
      </p>

      <button type="button" className="btn-primary mt-8 w-full" onClick={signInWithGoogle} disabled={pending !== null}>
        {pending === "google" ? "Opening Google…" : "Continue with Google"}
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
            readOnly={pending !== null}
            aria-invalid={emailFailed}
            aria-describedby={emailFailed ? "login-error" : undefined}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailFailed(false);
              setError(null);
              setStatus(null);
            }}
            className="field"
            placeholder="you@example.com"
          />
        </div>
        <button type="submit" className="btn-secondary w-full" disabled={pending !== null || !!status}>
          {pending === "email" ? "Sending…" : "Email me a sign-in link"}
        </button>
      </form>

      {status ? (
        <p className="mt-6 rounded-2xl bg-white p-4 text-lg text-forest-800" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="mt-6 rounded-2xl bg-red-50 p-4 text-lg text-red-900" id="login-error" role="alert">
          {error}
        </p>
      ) : null}
    </main>
  );
}
