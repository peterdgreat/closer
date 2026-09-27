"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatChildAge } from "@/lib/age";
import { fetchViewUrls } from "@/lib/upload-client";
import type { CurrentFamily } from "@/lib/family";
import { Avatar } from "@/components/ui/Avatar";
import { EditChildProfileModal } from "@/components/EditChildProfileModal";
import { Timeline } from "@/components/Timeline";
import { Settings } from "lucide-react";

function formatBirthDate(dateOfBirth: string): string {
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function HomeClient({ family }: { family: CurrentFamily }) {
  const router = useRouter();
  const child = family.child!;
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [childState, setChildState] = useState({
    name: child.name,
    date_of_birth: child.date_of_birth,
    profile_image_key: child.profile_image_key,
  });

  useEffect(() => {
    if (!child.profile_image_key) return;
    void fetchViewUrls(family.familyId, [child.profile_image_key])
      .then((urls) => setAvatarUrl(urls[child.profile_image_key!] ?? null))
      .catch(() => setAvatarUrl(null));
  }, [child.profile_image_key, family.familyId]);

  return (
    <main className="py-6">
      <Timeline
        familyId={family.familyId}
        childId={child.id}
        childDateOfBirth={childState.date_of_birth}
        childName={childState.name}
        isParent={family.isParent}
        currentUserId={family.userId}
        onMomentChanged={() => router.refresh()}
        featuredAside={
          <div className="flex min-w-0 items-start justify-between gap-4 border-b border-cream-200/80 pb-6">
            <div className="relative shrink-0">
              {family.isParent ? (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="group/avatar block rounded-full focus:outline-none focus:ring-2 focus:ring-forest-700 focus:ring-offset-2"
                  aria-label={`Edit ${childState.name} profile`}
                  title="Edit profile"
                >
                  <Avatar
                    src={avatarUrl}
                    name={childState.name}
                    size="lg"
                    className="ring-4 ring-forest-700/10 transition-transform group-hover/avatar:scale-105"
                  />
                  <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-forest-700 text-white shadow-sm">
                    <Settings className="h-3.5 w-3.5" />
                  </span>
                </button>
              ) : (
                <Avatar
                  src={avatarUrl}
                  name={childState.name}
                  size="lg"
                  className="ring-4 ring-forest-700/10"
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-forest-700">Memory Lane</p>
              <h1 className="mt-1 truncate font-serif text-3xl font-bold leading-tight text-ink-900">
                {childState.name}
              </h1>
              <p className="mt-1 text-base font-bold text-ink-700">
                {formatChildAge(childState.date_of_birth)}
              </p>
              <p className="mt-1 text-xs font-bold text-ink-500">
                Born {formatBirthDate(childState.date_of_birth)}
              </p>
            </div>
          </div>
        }
      />


      <EditChildProfileModal
        open={editOpen}
        child={{
          id: child.id,
          name: childState.name,
          date_of_birth: childState.date_of_birth,
          profile_image_key: childState.profile_image_key,
          currentAvatarUrl: avatarUrl,
        }}
        familyId={family.familyId}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => {
          setChildState({
            name: updated.name,
            date_of_birth: updated.date_of_birth,
            profile_image_key: updated.profile_image_key,
          });
          if (updated.newAvatarUrl !== undefined) {
            setAvatarUrl(updated.newAvatarUrl);
          }
          setEditOpen(false);
          router.refresh();
        }}
      />
    </main>
  );
}
