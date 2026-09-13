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
    if (error) {
      console.error("Failed to preview invite", { token, error });
    }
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
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center bg-cream-50 px-8 py-12">
      <div className="flex flex-col items-center text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-forest-700 text-white shadow-premium ring-4 ring-forest-700/10">
          <span className="text-3xl font-black">C</span>
        </div>
        
        <h1 className="mt-8 text-balance text-4xl font-black leading-tight tracking-tight text-ink-900">
          {childName ? `Join ${childName}'s family space` : "Join this family space"}
        </h1>
        
        <div className="mt-6 space-y-4">
          <p className="text-balance text-xl font-bold leading-relaxed text-ink-900">
            {preview.inviter_name} invited you as <strong>{relationship}</strong>.
          </p>
          <p className="text-balance text-lg leading-relaxed text-ink-700">
            Closer is a private place for your family to share {childName ? `${childName}'s` : "your family's"} photos, videos and memories.
          </p>
        </div>

        <div className="mt-10 w-full rounded-[2rem] bg-white p-6 shadow-premium ring-1 ring-cream-200/50">
          <InviteAccept token={token} childName={childName} />
          
          <div className="mt-6 border-t border-cream-100 pt-6">
            <p className="text-xs font-bold uppercase tracking-widest text-ink-500">
              Private & Secure
            </p>
            <p className="mt-2 text-sm text-ink-700">
              Only invited family members can see these memories. Your data is private and never sold.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

