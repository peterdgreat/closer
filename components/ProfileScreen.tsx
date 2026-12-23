"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { IMAGE_MIME_TYPES, validateUpload } from "@/lib/media";
import { fetchViewUrls, uploadSingleFileToR2 } from "@/lib/upload-client";

import { Avatar } from "@/components/ui/Avatar";
import { Toast, useToast } from "@/components/ui/Toast";
import { LogOut, Save, ChevronLeft, Camera, Trash2 } from "lucide-react";
import { purgeUploadRecovery } from "@/lib/upload-persistence";
import { useMemoryUploadQueue } from "@/components/MemoryUploadQueue";
import { InstallCloserPrompt } from "@/components/InstallCloserPrompt";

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
  const { jobs } = useMemoryUploadQueue();
  const supabase = createClient();
  const { toast, showToast, hideToast } = useToast();
  
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [pendingAvatar, setPendingAvatar] = useState<File | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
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
    setNameError(null);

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
        showToast(bad, "error");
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
        showToast("Profile is already up to date.");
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

      showToast("Profile updated successfully!");
      setPending(false);
      router.refresh();
    } catch (saveErr) {
      showToast(saveErr instanceof Error ? saveErr.message : "Could not save changes", "error");
      setPending(false);
    }
  }

  async function signOut() {
    if (jobs.some(job => job.status !== "completed") &&
      !window.confirm("Signing out will discard unfinished uploads on this device. Continue?")) return;
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      showToast("Could not sign out. Please retry.", "error");
      return;
    }
    try {
      await purgeUploadRecovery();
    } catch {
      window.alert("Signed out. Clear site data before sharing this device because local uploads could not be erased.");
    }
    window.location.replace("/login");
  }

  return (
    <main className="px-5 py-8 pb-32">
      <div className="flex items-center gap-4">
        <Link
          href="/home"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-ink-700 shadow-sm ring-1 ring-cream-200 transition-transform motion-safe:active:scale-95"
          aria-label="Back to timeline"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-3xl font-black tracking-tight text-ink-900">Profile</h1>
      </div>

      <form onSubmit={onSubmit} className="mt-8 space-y-8">
        <section className="flex flex-col items-center">
          <div className="relative">
            <Avatar 
              src={avatarUrl} 
              name={displayName} 
              size="xl" 
              className="h-32 w-32 ring-4 ring-forest-700/10" 
            />
            <label 
              htmlFor="profile-avatar" 
              className="absolute -bottom-1 -right-1 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-forest-700 text-white shadow-premium ring-2 ring-white transition-transform motion-safe:hover:scale-105 motion-safe:active:scale-95"
            >
              <Camera className="h-5 w-5" />
              <input
                id="profile-avatar"
                type="file"
                accept={IMAGE_MIME_TYPES.join(",")}
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  if (f) {
                    setPendingAvatar(f);
                    setRemoveAvatar(false);
                  }
                }}
              />
            </label>
          </div>
          {(initialProfile.avatarObjectKey || pendingAvatar) && !removeAvatar && (
            <button
              type="button"
              onClick={() => {
                setRemoveAvatar(true);
                setPendingAvatar(null);
              }}
              className="mt-4 flex items-center gap-1.5 text-sm font-bold text-clay-600 hover:text-clay-500"
            >
              <Trash2 className="h-4 w-4" /> Remove photo
            </button>
          )}
        </section>

        <section className="card-premium p-6 space-y-6">
          <h2 className="text-xl font-black text-ink-900">Information</h2>

          <div className="space-y-2">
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
            {nameError && (
              <p id="profile-name-err" className="text-sm font-bold text-clay-600" role="alert">
                {nameError}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <p className="label">Email</p>
            <div className="field flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere] bg-cream-50 text-ink-700">
              <span>{initialProfile.email ?? "Not set"}</span>
              <span className="text-sm font-bold text-ink-500">Managed by Auth</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="label">Family</p>
              <div className="field bg-cream-50/50 text-ink-700 opacity-80">{initialProfile.familyName}</div>
            </div>
            <div className="space-y-2">
              <p className="label">Role</p>
              <div className="field bg-cream-50/50 text-ink-700 opacity-80 capitalize">{initialProfile.relationship}</div>
            </div>
          </div>
        </section>

        <InstallCloserPrompt mode="manual" />

        <div className="space-y-3">
          <button
            type="submit"
            className="btn-primary w-full gap-2"
            disabled={pending}
          >
            <Save className="h-5 w-5" />
            {pending ? "Saving..." : "Save changes"}
          </button>
          
          <div className="pt-4">
            <button
              type="button"
              onClick={() => void signOut()}
              className="btn-secondary w-full gap-2 text-clay-600 ring-clay-500/20"
            >
              <LogOut className="h-5 w-5" />
              Sign out
            </button>
          </div>
        </div>
      </form>

      {toast && (
        <Toast 
          message={toast.message} 
          type={toast.type} 
          onClose={hideToast} 
        />
      )}
    </main>
  );
}

