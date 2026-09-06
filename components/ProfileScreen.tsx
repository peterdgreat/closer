"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { IMAGE_MIME_TYPES, validateUpload } from "@/lib/media";
import { fetchViewUrls, uploadSingleFileToR2 } from "@/lib/upload-client";

export function ProfileScreen({
  initialProfile,
}: {
  initialProfile: {
    userId: string;
    displayName: string;
    email: string | undefined;
    avatarObjectKey: string | null;
    role: string;
    relationship: string;
    familyName: string;
  };
}) {
  const router = useRouter();
  const supabase = createClient();
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [pendingAvatar, setPendingAvatar] = useState<File | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!initialProfile.avatarObjectKey) return;
    void fetchViewUrls({ userId: initialProfile.userId }, [initialProfile.avatarObjectKey])
      .then((urls) => setAvatarUrl(urls[initialProfile.avatarObjectKey!] ?? null))
      .catch(() => setAvatarUrl(null));
  }, [initialProfile.avatarObjectKey, initialProfile.userId]);

  useEffect(() => {
    if (!pendingAvatar) return;
    const url = URL.createObjectURL(pendingAvatar);
    setAvatarUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingAvatar]);

  useEffect(() => {
    if (removeAvatar && !pendingAvatar) {
      setAvatarUrl(null);
    } else if (!pendingAvatar && !removeAvatar && initialProfile.avatarObjectKey) {
      void fetchViewUrls({ userId: initialProfile.userId }, [initialProfile.avatarObjectKey])
        .then((urls) => setAvatarUrl(urls[initialProfile.avatarObjectKey!] ?? null))
        .catch(() => setAvatarUrl(null));
    }
  }, [removeAvatar, pendingAvatar, initialProfile.avatarObjectKey, initialProfile.userId]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNameError(null);
    setSaved(false);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setNameError("Display name is required.");
      nameRef.current?.focus();
      return;
    }
    if (trimmedName.length > 80) {
      setNameError("Display name is too long (80 character limit).");
      nameRef.current?.focus();
      return;
    }

    let avatarUpload:
      | { mimeType: string; size: number }
      | null
      | undefined;

    if (removeAvatar) {
      avatarUpload = null;
    } else if (pendingAvatar) {
      const bad = validateUpload("user_avatar", pendingAvatar.type, pendingAvatar.size);
      if (bad) {
        setError(bad);
        return;
      }
      avatarUpload = { mimeType: pendingAvatar.type, size: pendingAvatar.size };
    }

    setPending(true);
    try {
      const body: Record<string, unknown> = {};
      if (trimmedName !== initialProfile.displayName) body.displayName = trimmedName;
      if (avatarUpload !== undefined) body.avatar = avatarUpload === null ? null : avatarUpload;

      if (Object.keys(body).length === 0) {
        setSaved(true);
        setPending(false);
        return;
      }

      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        profile?: { id: string; display_name: string; avatar_object_key: string | null };
        signedUpload?: { objectKey: string; uploadUrl: string };
        error?: string;
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not save changes");
      }

      if (payload.signedUpload && pendingAvatar) {
        await uploadSingleFileToR2({
          uploadUrl: payload.signedUpload.uploadUrl,
          file: pendingAvatar,
        });
        const urls = await fetchViewUrls({ userId: initialProfile.userId }, [payload.signedUpload.objectKey]);
        const newUrl = urls[payload.signedUpload.objectKey] ?? null;
        setAvatarUrl(newUrl);
      } else if (removeAvatar) {
        setAvatarUrl(null);
      }

      setSaved(true);
      setPending(false);
      router.refresh();
    } catch (saveErr) {
      setError(saveErr instanceof Error ? saveErr.message : "Could not save changes");
      setPending(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <main className="px-5 py-8">
      <div className="flex items-center gap-3">
        <Link
          href="/home"
          className="btn-secondary !min-h-tap !min-w-tap !px-3 !py-3 text-sm font-semibold"
          aria-label="Back to timeline"
        >
          ← Back
        </Link>
        <h1 className="text-3xl font-extrabold text-ink-900">My profile</h1>
      </div>

      <form onSubmit={onSubmit} className="mt-8 space-y-6">
        <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-cream-200">
          <div className="flex items-start gap-4">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt="Your profile photo"
                className="h-24 w-24 rounded-full object-cover ring-2 ring-white"
              />
            ) : (
              <div
                className="flex h-24 w-24 items-center justify-center rounded-full bg-forest-700 text-3xl font-extrabold text-white"
                aria-hidden
              >
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="flex-1 space-y-2">
              <label className="label !mb-0" htmlFor="profile-avatar">
                Profile photo
              </label>
              <input
                id="profile-avatar"
                type="file"
                accept={IMAGE_MIME_TYPES.join(",")}
                className="field file:mr-3 file:rounded-xl file:border-0 file:bg-cream-200 file:px-3 file:py-2 file:font-semibold"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  if (f) {
                    setPendingAvatar(f);
                    setRemoveAvatar(false);
                  }
                }}
              />
              {(initialProfile.avatarObjectKey || pendingAvatar) ? (
                <button
                  type="button"
                  onClick={() => {
                    setRemoveAvatar(true);
                    setPendingAvatar(null);
                  }}
                  className="text-base font-semibold text-clay-600 underline"
                >
                  Remove picture
                </button>
              ) : null}
            </div>
          </div>
        </section>

        <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-cream-200 space-y-5">
          <h2 className="text-xl font-extrabold text-ink-900">Information</h2>

          <div>
            <label htmlFor="profile-name" className="label">Display name</label>
            <input
              ref={nameRef}
              id="profile-name"
              type="text"
              className="field"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              aria-invalid={!!nameError}
              aria-describedby={nameError ? "profile-name-err" : undefined}
            />
            {nameError ? (
              <p id="profile-name-err" className="mt-2 text-base text-clay-600" role="alert">
                {nameError}
              </p>
            ) : null}
          </div>

          <div>
            <p className="label">Email</p>
            <div className="field text-ink-700" aria-label="Account email managed by Supabase Auth">
              {initialProfile.email ?? "Not set"}
              <span className="ml-2 text-xs text-ink-500">(managed by sign-in)</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="label">Family</p>
              <div className="field text-ink-700">{initialProfile.familyName}</div>
            </div>
            <div>
              <p className="label">Role</p>
              <div className="field text-ink-700 capitalize">{initialProfile.relationship}</div>
            </div>
          </div>
        </section>

        {error ? (
          <p className="text-lg text-clay-600" role="alert">{error}</p>
        ) : null}
        {saved ? (
          <p className="rounded-2xl bg-forest-50 p-3 text-lg font-semibold text-forest-800" role="status">
            Saved ✓
          </p>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => void signOut()}
            className="btn-secondary w-full sm:w-auto"
          >
            Sign out
          </button>
          <button
            type="submit"
            className="btn-primary w-full sm:w-auto"
            disabled={pending}
          >
            {pending ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </main>
  );
}
