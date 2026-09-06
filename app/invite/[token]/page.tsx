import { createClient } from "@/lib/supabase/server";
import InviteExpired, { relationshipLabel } from "./InviteStates";
import { InviteAccept } from "@/components/InviteAccept";

type Preview = {
  family_id: string;
  family_name: string;
  child_name: string | null;
  inviter_name: string;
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
        title="This invitation isn't valid"
        message="Ask the parent to send you a new link."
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

  const childName = preview.child_name;
  const relationship = relationshipLabel(preview.intended_relationship);

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-forest-700">Closer</p>
      <h1 className="mt-3 text-4xl font-extrabold leading-tight text-ink-900">
        {childName ? `Join ${childName}'s family` : "Join this family"}
      </h1>
      <p className="mt-4 text-xl leading-relaxed text-ink-700">
        {preview.inviter_name} invited you as <strong>{relationship}</strong>. This is a private
        family space. Only invited people can see photos and videos.
      </p>
      <InviteAccept token={token} />
    </main>
  );
}
