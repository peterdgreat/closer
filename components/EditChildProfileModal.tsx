"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { IMAGE_MIME_TYPES, validateUpload } from "@/lib/media";
import { uploadSingleFileToR2 } from "@/lib/upload-client";
import { Toast, useToast } from "@/components/ui/Toast";

export function EditChildProfileModal({
  open,
  child,
  familyId,
  onClose,
  onSaved,
}: {
  open: boolean;
  child: {
    id: string;
    name: string;
    date_of_birth: string;
    profile_image_key: string | null;
    currentAvatarUrl?: string | null;
  };
  familyId: string;
  onClose: () => void;
  onSaved: (updated: {
    name: string;
    date_of_birth: string;
    profile_image_key: string | null;
    newAvatarUrl?: string | null;
  }) => void;
}) {
  const { toast, showToast, hideToast } = useToast();
  const [name, setName] = useState(child.name);
  const [dob, setDob] = useState(child.date_of_birth);
  const [pendingAvatar, setPendingAvatar] = useState<File | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dobError, setDobError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(child.currentAvatarUrl ?? null);

  useEffect(() => {
    if (open) {
      setName(child.name);
      setDob(child.date_of_birth);
      setPendingAvatar(null);
      setRemoveAvatar(false);
      setError(null);
      setDobError(null);
      setPending(false);
      setPreviewUrl(child.currentAvatarUrl ?? null);
      setTimeout(() => cancelRef.current?.focus(), 50);
    }
  }, [open, child]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!pendingAvatar) return;
    const url = URL.createObjectURL(pendingAvatar);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingAvatar]);

  useEffect(() => {
    if (removeAvatar && !pendingAvatar) {
      setPreviewUrl(null);
    } else if (!pendingAvatar && !removeAvatar) {
      setPreviewUrl(child.currentAvatarUrl ?? null);
    }
  }, [removeAvatar, pendingAvatar, child.currentAvatarUrl]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDobError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Child name is required.");
      return;
    }
    if (trimmedName.length > 60) {
      setError("Child name is too long (60 character limit).");
      showToast("Child name is too long.", "error");
      return;
    }
    if (!dob) {
      setDobError("Date of birth is required.");
      showToast("Date of birth is required.", "error");
      return;
    }
    const dobDate = new Date(dob + "T00:00:00");
    if (Number.isNaN(dobDate.getTime())) {
      setDobError("Invalid date of birth.");
      showToast("Invalid date of birth.", "error");
      return;
    }
    if (dobDate.getTime() > Date.now() + 10 * 60 * 1000) {
      setDobError("Date of birth cannot be in the future.");
      showToast("Date of birth cannot be in the future.", "error");
      return;
    }

    let avatarUpload:
      | { mimeType: string; size: number }
      | null
      | undefined;

    if (removeAvatar) {
      avatarUpload = null;
    } else if (pendingAvatar) {
      const bad = validateUpload("child_avatar", pendingAvatar.type, pendingAvatar.size);
      if (bad) {
        setError(bad);
        showToast(bad, "error");
        return;
      }
      avatarUpload = { mimeType: pendingAvatar.type, size: pendingAvatar.size };
    }

    setPending(true);
    try {
      const body: Record<string, unknown> = {
        childId: child.id,
        familyId,
        name: trimmedName,
        dateOfBirth: dob,
      };
      if (avatarUpload !== undefined) {
        body.profileImage = avatarUpload === null ? null : avatarUpload;
      }

      const response = await fetch("/api/children", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        child?: { id: string; name: string; date_of_birth: string; profile_image_key: string | null };
        signedUpload?: { objectKey: string; uploadUrl: string };
        error?: string;
        issues?: unknown;
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not save changes");
      }

      let newAvatarUrl: string | null | undefined;
      if (payload.signedUpload && pendingAvatar) {
        await uploadSingleFileToR2({
          uploadUrl: payload.signedUpload.uploadUrl,
          file: pendingAvatar,
        });
        const urls = await fetch("/api/media/view-urls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            familyId,
            objectKeys: [payload.signedUpload.objectKey],
          }),
        }).then((r) => r.json()) as { urls?: Record<string, string> };
        newAvatarUrl = urls.urls?.[payload.signedUpload.objectKey] ?? null;
      } else if (removeAvatar) {
        newAvatarUrl = null;
      }

      showToast("Profile updated!");
      onSaved({
        name: payload.child?.name ?? trimmedName,
        date_of_birth: payload.child?.date_of_birth ?? dob,
        profile_image_key: payload.child?.profile_image_key ?? child.profile_image_key,
        newAvatarUrl,
      });
    } catch (saveErr) {
      setError(saveErr instanceof Error ? saveErr.message : "Could not save changes");
      showToast(saveErr instanceof Error ? saveErr.message : "Could not save changes", "error");
      setPending(false);
    }
  }

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 px-3 py-4 sm:items-center"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-child-title"
      >
        <form
          onSubmit={onSubmit}
          className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl ring-1 ring-cream-200"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <h2 id="edit-child-title" className="text-2xl font-extrabold text-ink-900">
              Edit profile
            </h2>
            <button
              type="button"
              ref={cancelRef}
              onClick={onClose}
              disabled={pending}
              aria-label="Close"
              className="min-h-tap min-w-tap rounded-2xl text-ink-700 hover:bg-cream-100"
            >
              ✕
            </button>
          </div>

          <div className="mt-5 space-y-5">
            <div className="flex items-center gap-4">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={`${name} profile preview`}
                  className="h-24 w-24 rounded-full object-cover ring-2 ring-white"
                />
              ) : (
                <div
                  className="flex h-24 w-24 items-center justify-center rounded-full bg-forest-700 text-3xl font-extrabold text-white"
                  aria-hidden
                >
                  {name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="flex-1 space-y-2">
                <label className="label !mb-0" htmlFor="edit-child-avatar">
                  Profile picture
                </label>
                <input
                  id="edit-child-avatar"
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
                {child.profile_image_key || pendingAvatar ? (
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

            <div>
              <label htmlFor="edit-child-name" className="label">Name</label>
              <input
                id="edit-child-name"
                type="text"
                className="field"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="edit-child-dob" className="label">Date of birth</label>
              <input
                id="edit-child-dob"
                type="date"
                className="field"
                value={dob}
                max={new Date().toISOString().split("T")[0]}
                onChange={(e) => setDob(e.target.value)}
                required
              />
              {dobError ? (
                <p className="mt-2 text-base text-clay-600" role="alert">{dobError}</p>
              ) : null}
            </div>

            {error ? (
              <p className="text-lg text-clay-600" role="alert">{error}</p>
            ) : null}
          </div>

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="btn-secondary w-full sm:w-auto"
            >
              Cancel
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
      </div>

      {toast && (
        <Toast 
          message={toast.message} 
          type={toast.type} 
          onClose={hideToast} 
        />
      )}
    </>
  );
}
