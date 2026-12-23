"use client";

import { useRef, useState } from "react";
import { selectFamily } from "@/app/select-family";
import { createClient } from "@/lib/supabase/client";
import { LogIn, UserPlus } from "lucide-react";

export function InviteAccept({ token, signedIn }: { token: string; signedIn: boolean }) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: joined, error: acceptError } = await supabase.rpc("accept_invite", { p_token: token });
      if (!joined || acceptError) throw acceptError;
      const selected = await selectFamily(joined).catch(() => false);
      window.location.replace(selected ? "/home" : "/family");
    } catch {
      setError("Couldn’t join. Try again or ask the parent for a new invitation.");
      busy.current = false;
      setPending(false);
    }
  }

  if (signedIn === false) {
    return (
      <div className="space-y-4">
        <a
          className="btn-primary w-full gap-2"
          href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}
        >
          <LogIn className="h-5 w-5" />
          Sign in to join
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        className="btn-primary w-full gap-2 shadow-premium hover:shadow-premium-hover"
        onClick={join}
        disabled={pending}
      >
        {pending ? (
          "Joining..."
        ) : (
          <>
            <UserPlus className="h-5 w-5" />
            Join this family
          </>
        )}
      </button>
      {error ? (
        <p className="text-sm font-bold text-red-900" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

