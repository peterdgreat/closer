"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatChildHeading } from "@/lib/age";
import { fetchViewUrls } from "@/lib/upload-client";
import type { CurrentFamily } from "@/lib/family";
import { Timeline } from "@/components/Timeline";

export function HomeClient({ family }: { family: CurrentFamily }) {
  const child = family.child!;
  const heading = formatChildHeading(child.name, child.date_of_birth);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!child.profile_image_key) return;
    void fetchViewUrls(family.familyId, [child.profile_image_key])
      .then((urls) => setAvatarUrl(urls[child.profile_image_key!]))
      .catch(() => setAvatarUrl(null));
  }, [child.profile_image_key, family.familyId]);

  return (
    <main className="px-5 py-6">
      <section className="flex items-center gap-4">
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt={`${child.name} profile photo`}
            className="h-20 w-20 rounded-full object-cover ring-2 ring-white"
          />
        ) : (
          <div
            className="flex h-20 w-20 items-center justify-center rounded-full bg-forest-700 text-2xl font-extrabold text-white"
            aria-hidden
          >
            {child.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div>
          <h1 className="text-2xl font-extrabold leading-tight text-ink-900">{heading}</h1>
          <p className="text-base text-ink-700">Private family timeline</p>
        </div>
      </section>

      {family.isParent ? (
        <Link href="/moments/new" className="btn-primary mt-6 w-full">
          Add a moment
        </Link>
      ) : (
        <p className="mt-6 rounded-2xl bg-white p-4 text-lg text-ink-700">
          New photos and videos from {child.name} appear here.
        </p>
      )}

      <Timeline familyId={family.familyId} isParent={family.isParent} currentUserId={family.userId} />
    </main>
  );
}
