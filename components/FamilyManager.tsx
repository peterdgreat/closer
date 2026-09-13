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

import { Avatar } from "@/components/ui/Avatar";
import { Toast, useToast } from "@/components/ui/Toast";
import { UserPlus, Share2, Copy, Trash2, CheckCircle, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { fetchApi } from "@/lib/api-client";
import Link from "next/link";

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
  const { toast, showToast, hideToast } = useToast();
  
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
    try {
      const payload = await fetchApi<{ invite?: { token: string } }>("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ familyId, relationship }),
      }, "Could not create invite");
      if (!payload.invite) throw new Error("Could not create invite");
      setInviteLink(inviteUrl(payload.invite.token, window.location.origin));
      showToast("Invite link created!");
    } catch (createError) {
      const message = createError instanceof Error ? createError.message : "Could not create invite";
      setError(message);
      showToast(message, "error");
    } finally {
      setPending(false);
    }
  }

  async function copyLink() {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      showToast("Link copied to clipboard!");
    } catch {
      showToast("Could not copy the invite link. Please copy it manually.", "error");
    }
  }

  async function nativeShare() {
    if (!inviteLink) return;
    if (canShare) {
      try {
        await navigator.share({
          title: "Join our family on Closer",
          text: shareText,
          url: inviteLink,
        });
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          window.open(whatsAppShareUrl(shareText), "_blank");
        }
      }
    } else {
      window.open(whatsAppShareUrl(shareText), "_blank");
    }
  }

  async function revoke(member: Member) {
    if (!confirm(`Remove ${member.displayName} from this family?`)) return;
    const supabase = createClient();
    const { error: deleteError } = await supabase.from("family_members").delete().eq("id", member.id);
    if (deleteError) {
      showToast(deleteError.message, "error");
      return;
    }
    setList((current) => current.filter((m) => m.id !== member.id));
    showToast(`${member.displayName} removed from family`);
  }

  return (
    <div className="px-5 py-8 pb-32">
      <div className="flex items-center gap-4">
        <Link
          href="/home"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-ink-700 shadow-sm ring-1 ring-cream-200 transition-transform active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-3xl font-black tracking-tight text-ink-900">Family</h1>
      </div>

      <div className="mt-8 space-y-12">
        <section aria-labelledby="members-heading">
          <h2 id="members-heading" className="text-xl font-black text-ink-900">
            People in this family
          </h2>
          <div className="mt-4 space-y-4">
            {list.map((member) => (
              <div key={member.id} className="card-premium flex items-center justify-between p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={member.displayName} size="md" className="ring-0" />
                  <div className="min-w-0">
                    <p className="text-base font-black tracking-tight text-ink-900">
                      {member.displayName} {member.userId === currentUserId && "(You)"}
                    </p>
                    <p className="text-sm font-bold text-ink-500 capitalize">{member.relationship}</p>
                  </div>
                </div>
                {isParent && member.userId !== currentUserId && (
                  <button 
                    type="button" 
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-clay-600 transition-colors hover:bg-clay-50" 
                    onClick={() => void revoke(member)}
                    aria-label={`Remove ${member.displayName}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {isParent && (
          <section aria-labelledby="invite-heading">
            <h2 id="invite-heading" className="text-xl font-black text-ink-900">
              Invite someone
            </h2>
            <p className="mt-2 text-sm text-ink-700">
              Closer is better together. Invite grandparents and family members to {childName ? `${childName}'s` : "your"} private space.
            </p>
            
            <form onSubmit={createInvite} className="mt-6 space-y-4">
              <div className="space-y-2">
                <label htmlFor="relationship" className="label">
                  Who are you inviting?
                </label>
                <select
                  id="relationship"
                  className="field appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20fill%3D%22none%22%20viewBox%3D%220%200%2020%2020%22%3E%3Cpath%20stroke%3D%22%236B5D50%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20stroke-width%3D%221.5%22%20d%3D%22m6%208%204%204%204-4%22%2F%3E%3C%2Fsvg%3E')] bg-[length:1.25rem_1.25rem] bg-[right_1rem_center] bg-no-repeat pr-10"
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
              <button 
                type="submit" 
                className="btn-primary w-full gap-2 shadow-premium hover:shadow-premium-hover" 
                disabled={pending}
              >
                <UserPlus className="h-5 w-5" />
                {pending ? "Creating link..." : "Create invite link"}
              </button>
            </form>

            {inviteLink && (
              <div className="mt-6 space-y-4 rounded-3xl bg-forest-700 p-6 text-white shadow-premium animate-in zoom-in-95 duration-200">
                <div className="space-y-1">
                  <p className="text-xs font-black uppercase tracking-widest text-forest-100">
                    Invite Link Ready
                  </p>
                  <p className="break-all text-sm font-bold text-white/90">{inviteLink}</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyLink()}
                    className="flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-sm font-bold transition-colors hover:bg-white/20"
                  >
                    {copied ? <CheckCircle className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void nativeShare()}
                    className="flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-forest-800 transition-colors hover:bg-forest-50"
                  >
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>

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

