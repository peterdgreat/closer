"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Toast, useToast } from "@/components/ui/Toast";
import { LogIn, UserPlus } from "lucide-react";

export function InviteAccept({ token, childName }: { token: string; childName: string | null }) {
  const router = useRouter();
  const { toast, showToast, hideToast } = useToast();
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
      showToast(acceptError.message, "error");
      return;
    }
    showToast("Joined family successfully!");
    router.replace("/home");
    router.refresh();
  }

  if (signedIn === false) {
    return (
      <div className="space-y-4">
        <p className="text-base font-bold text-ink-700">First, sign in so we know it&apos;s you.</p>
        <a 
          className="btn-primary w-full gap-2 shadow-premium hover:shadow-premium-hover" 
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
        disabled={pending || signedIn === null}
      >
        {pending ? (
          "Joining..."
        ) : (
          <>
            <UserPlus className="h-5 w-5" />
            Join {childName ? `${childName}'s family` : "this family"}
          </>
        )}
      </button>
      {error ? (
        <p className="text-sm font-bold text-clay-600" role="alert">
          {error}
        </p>
      ) : null}

      {toast && (
        <Toast 
          message={toast.message} 
          type={toast.type} 
          onClose={hideToast} 
        />
      )}
    </div>
  );
}

