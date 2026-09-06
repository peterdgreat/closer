"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatChildHeading } from "@/lib/age";
import { fetchViewUrls } from "@/lib/upload-client";
import type { CurrentFamily } from "@/lib/family";
import { Timeline } from "@/components/Timeline";
import { EditChildProfileModal } from "@/components/EditChildProfileModal";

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
    <main className="px-5 py-6">
      <section className="flex items-center gap-4">
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt={`${childState.name} profile photo`}
            className="h-20 w-20 rounded-full object-cover ring-2 ring-white"
          />
        ) : (
          <div
            className="flex h-20 w-20 items-center justify-center rounded-full bg-forest-700 text-2xl font-extrabold text-white"
            aria-hidden
          >
            {childState.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold leading-tight text-ink-900">
            {formatChildHeading(childState.name, childState.date_of_birth)}
          </h1>
          <p className="text-base text-ink-700">Private family timeline</p>
        </div>
        {family.isParent ? (
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="btn-secondary !min-h-tap !min-w-tap !px-3 !py-3 text-sm font-semibold"
            aria-label={`Edit ${childState.name} profile`}
          >
            Edit profile
          </button>
        ) : null}
      </section>

      {family.isParent ? (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link href="/moments/new" className="btn-primary flex-1 text-center">
            Add a moment
          </Link>
          <Link href="/family" className="btn-secondary flex-1 text-center">
            Family settings
          </Link>
          <Link href="/profile" className="btn-secondary flex-1 text-center">
            My profile
          </Link>
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <p className="rounded-2xl bg-white p-4 text-lg text-ink-700 flex-1">
            New photos and videos from {childState.name} appear here.
          </p>
          <Link href="/family" className="btn-secondary flex-1 text-center">
            Family
          </Link>
          <Link href="/profile" className="btn-secondary flex-1 text-center">
            My profile
          </Link>
        </div>
      )}

      <Timeline
        familyId={family.familyId}
        childId={child.id}
        childDateOfBirth={childState.date_of_birth}
        childName={childState.name}
        isParent={family.isParent}
        currentUserId={family.userId}
        onMomentChanged={() => router.refresh()}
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
