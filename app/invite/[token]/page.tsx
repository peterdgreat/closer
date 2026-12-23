import { createClient } from "@/lib/supabase/server";
import InviteExpired, { relationshipLabel } from "./InviteStates";
import { InviteAccept } from "@/components/InviteAccept";

type Preview = {
  intended_relationship: string;
  expires_at: string;
  accepted_at: string | null;
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("preview_invite", { p_token: token });

  const preview = (Array.isArray(data) ? data[0] : data) as Preview | null;

  if (error || !preview) {
    return (
      <InviteExpired
        title="This invitation is unavailable"
        message="If you already joined, sign in to see the family. Otherwise ask the parent for a new link."
      />
    );
  }

  if (preview.accepted_at) {
    return (
      <InviteExpired
        title="This invitation was already used"
        message="If you already joined, sign in to see the family. Otherwise ask for a new invite."
      />
    );
  }

  if (new Date(preview.expires_at).getTime() <= Date.now()) {
    return (
      <InviteExpired
        title="This invitation has expired"
        message="Ask the parent to send a new invite link."
      />
    );
  }

  const relationship = relationshipLabel(preview.intended_relationship);

  const { data: { user } } = await supabase.auth.getUser();

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center bg-cream-50 px-8 py-12">
      <div className="flex flex-col items-center text-center">
        <h1 className="text-balance text-3xl font-black leading-tight text-ink-900">
          You’re invited to a private family album
        </h1>
        <p className="mt-4 text-lg text-ink-700">
          You’re invited as <strong>{relationship}</strong>.{" "}
          {user ? "Choose Join this family to accept." : "Sign in to review and accept your invitation."}
        </p>
        <div className="mt-8 w-full">
          <InviteAccept token={token} signedIn={Boolean(user)} />
        </div>
      </div>
    </main>
  );
}

