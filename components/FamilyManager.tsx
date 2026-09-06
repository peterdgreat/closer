"use client";

import { FormEvent, useMemo, useState } from "react";
import { RELATIONSHIP_OPTIONS, type FamilyRole, type InviteRelationship } from "@/lib/database.types";
import { inviteShareText, inviteUrl, whatsAppShareUrl } from "@/lib/share";
import { createClient } from "@/lib/supabase/client";

type Member = {
  id: string;
  userId: string;
  role: FamilyRole;
  relationship: string;
  displayName: string;
};

export function FamilyManager({
  familyId,
  childName,
  isParent,
  currentUserId,
  members,
}: {
  familyId: string;
  childName: string | null;
  isParent: boolean;
  currentUserId: string;
  members: Member[];
}) {
  const [relationship, setRelationship] = useState<InviteRelationship>("grandma");
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [list, setList] = useState(members);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const shareText = useMemo(
    () => (inviteLink ? inviteShareText(childName, inviteLink) : ""),
    [inviteLink, childName],
  );

  async function createInvite(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setCopied(false);
    const response = await fetch("/api/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ familyId, relationship }),
    });
    const payload = (await response.json()) as { invite?: { token: string }; error?: string };
    setPending(false);
    if (!response.ok || !payload.invite) {
      setError(payload.error || "Could not create invite");
      return;
    }
    setInviteLink(inviteUrl(payload.invite.token, window.location.origin));
  }

  async function copyLink() {
    if (!inviteLink) return;
    await navigator.clipboard.writeText(inviteLink);
    setCopied(true);
  }

  async function nativeShare() {
    if (!inviteLink || !navigator.share) return;
    await navigator.share({ title: "Closer family invite", text: shareText, url: inviteLink });
  }

  async function revoke(member: Member) {
    if (member.userId === currentUserId) return;
    const confirmed = window.confirm(`Remove ${member.displayName} from this family?`);
    if (!confirmed) return;
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("family_members").delete().eq("id", member.id);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setList((current) => current.filter((row) => row.id !== member.id));
  }

  return (
    <div className="mt-8 space-y-8">
      <section aria-labelledby="members-heading">
        <h2 id="members-heading" className="text-2xl font-extrabold text-ink-900">
          People in this family
        </h2>
        <ul className="mt-4 space-y-3">
          {list.map((member) => (
            <li key={member.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-cream-200">
              <p className="text-xl font-bold text-ink-900">{member.displayName}</p>
              <p className="text-lg text-ink-700">{member.relationship}</p>
              {isParent && member.userId !== currentUserId ? (
                <button type="button" className="btn-danger mt-3 w-full" onClick={() => void revoke(member)}>
                  Remove access
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {isParent ? (
        <section aria-labelledby="invite-heading">
          <h2 id="invite-heading" className="text-2xl font-extrabold text-ink-900">
            Invite someone
          </h2>
          <form onSubmit={createInvite} className="mt-4 space-y-4">
            <div>
              <label htmlFor="relationship" className="label">
                Who are they?
              </label>
              <select
                id="relationship"
                className="field"
                value={relationship}
                onChange={(event) => setRelationship(event.target.value as InviteRelationship)}
              >
                {RELATIONSHIP_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn-primary w-full" disabled={pending}>
              {pending ? "Creating link…" : "Create invite link"}
            </button>
          </form>

          {inviteLink ? (
            <div className="mt-5 space-y-3 rounded-2xl bg-white p-4 ring-1 ring-cream-200">
              <p className="break-all text-base text-ink-700">{inviteLink}</p>
              <button type="button" className="btn-secondary w-full" onClick={() => void copyLink()}>
                {copied ? "Copied" : "Copy link"}
              </button>
              <a className="btn-secondary w-full" href={whatsAppShareUrl(shareText)} target="_blank" rel="noreferrer">
                Share on WhatsApp
              </a>
              {canShare ? (
                <button type="button" className="btn-secondary w-full" onClick={() => void nativeShare()}>
                  Share another way
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {error ? (
        <p className="text-lg text-clay-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
