"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function InviteAccept({ token }: { token: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    const supabase = createClient();
    void supabase.auth.getUser().then(({ data }) => setSignedIn(Boolean(data.user)));
  }, []);

  async function join() {
    setPending(true);
    setError(null);
    const supabase = createClient();
    const { error: acceptError } = await supabase.rpc("accept_invite", { p_token: token });
    if (acceptError) {
      setPending(false);
      setError(acceptError.message);
      return;
    }
    router.replace("/home");
    router.refresh();
  }

  if (signedIn === false) {
    return (
      <div className="mt-8 space-y-4">
        <p className="text-xl text-ink-700">First, sign in so we know it is you.</p>
        <a className="btn-primary w-full" href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>
          Sign in to join
        </a>
      </div>
    );
  }

  return (
    <div className="mt-8 space-y-4">
      <button type="button" className="btn-primary w-full" onClick={join} disabled={pending || signedIn === null}>
        {pending ? "Joining…" : "Join this family"}
      </button>
      {error ? (
        <p className="text-lg text-clay-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
