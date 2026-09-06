"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { TimelineMoment } from "@/components/Timeline";
import { fetchViewUrls, uploadSingleFileToR2 } from "@/lib/upload-client";
import {
  IMAGE_MIME_TYPES,
  MAX_IMAGES_PER_MOMENT,
  VIDEO_MIME_TYPES,
  validateUpload,
} from "@/lib/media";
import {
  occurredAtValidationMessage,
  validateOccurredAt,
} from "@/lib/age";

type PatchMedia = {
  id: string;
  object_key: string;
  kind: "image" | "video";
  mime_type: string;
  byte_size: number;
  sort_order: number;
};

export function EditMomentModal({
  open,
  moment,
  familyId,
  childDateOfBirth,
  childName,
  onClose,
  onSaved,
  onNewUrls,
}: {
  open: boolean;
  moment: TimelineMoment;
  familyId: string;
  childDateOfBirth: string;
  childName: string;
  onClose: () => void;
  onSaved: (updated: TimelineMoment, newUrls: Record<string, string>) => void;
  onNewUrls?: (urls: Record<string, string>) => void;
}) {
  const [caption, setCaption] = useState(moment.caption ?? "");
  const [customDate, setCustomDate] = useState("");
  const [customTime, setCustomTime] = useState("");
  const [media, setMedia] = useState<PatchMedia[]>(
    moment.media.map((m, i) => ({
      id: m.id,
      object_key: m.object_key,
      kind: m.kind,
      mime_type: m.mime_type,
      byte_size: 0,
      sort_order: i,
    })),
  );
  const [removedMediaIds, setRemovedMediaIds] = useState<Set<string>>(new Set());
  const [pendingAdd, setPendingAdd] = useState<File[]>([]);
  const [pendingVideo, setPendingVideo] = useState<File | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const photoAccept = IMAGE_MIME_TYPES.join(",");
  const videoAccept = VIDEO_MIME_TYPES.join(",");

  function toLocalDateInputValue(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function toLocalTimeInputValue(date: Date): string {
    const h = String(date.getHours()).padStart(2, "0");
    const m = String(date.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  }

  useEffect(() => {
    if (open) {
      setCaption(moment.caption ?? "");
      const occurred = new Date(moment.occurred_at);
      setCustomDate(toLocalDateInputValue(occurred));
      setCustomTime(toLocalTimeInputValue(occurred));
      setMedia(
        moment.media.map((m, i) => ({
          id: m.id,
          object_key: m.object_key,
          kind: m.kind,
          mime_type: m.mime_type,
          byte_size: 0,
          sort_order: i,
        })),
      );
      setRemovedMediaIds(new Set());
      setPendingAdd([]);
      setPendingVideo(null);
      setError(null);
      setDateError(null);
      setPending(false);
      setTimeout(() => cancelRef.current?.focus(), 50);
    }
  }, [open, moment]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const remainingImages = useMemo(() => {
    const existing = media.filter(
      (m) => m.kind === "image" && !removedMediaIds.has(m.id),
    ).length;
    return Math.max(0, MAX_IMAGES_PER_MOMENT - existing - pendingAdd.length);
  }, [media, removedMediaIds, pendingAdd]);

  const existingVideo = useMemo(() => {
    return media.some(
      (m) => m.kind === "video" && !removedMediaIds.has(m.id),
    );
  }, [media, removedMediaIds]);

  function resolveOccurredAt(): Date {
    const d = new Date(customDate + "T" + customTime);
    if (Number.isNaN(d.getTime())) return new Date(moment.occurred_at);
    return d;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDateError(null);

    const occurredAt = resolveOccurredAt();
    const validation = validateOccurredAt({
      occurredAt,
      childDateOfBirth,
    });
    if (!validation.ok) {
      setDateError(occurredAtValidationMessage(validation, childName));
      return;
    }

    const totalMediaAfterRemove = media.filter((m) => !removedMediaIds.has(m.id)).length +
      pendingAdd.length + (pendingVideo ? 1 : 0);
    if (totalMediaAfterRemove === 0) {
      setError("A memory must keep at least one photo or video.");
      return;
    }

    for (const file of pendingAdd) {
      const bad = validateUpload("moment_image", file.type, file.size);
      if (bad) {
        setError(bad);
        return;
      }
    }
    if (pendingVideo) {
      const bad = validateUpload("moment_video", pendingVideo.type, pendingVideo.size);
      if (bad) {
        setError(bad);
        return;
      }
    }

    setPending(true);
    try {
      const addMedia = [
        ...pendingAdd.map((file) => ({
          kind: "moment_image" as const,
          mimeType: file.type,
          size: file.size,
          file,
        })),
        ...(pendingVideo
          ? [{
              kind: "moment_video" as const,
              mimeType: pendingVideo.type,
              size: pendingVideo.size,
              file: pendingVideo,
            }]
          : []),
      ];

      const body: Record<string, unknown> = {
        momentId: moment.id,
        caption: caption.trim() || null,
        occurredAt: occurredAt.toISOString(),
      };
      if (removedMediaIds.size > 0) {
        body.removeMediaIds = Array.from(removedMediaIds);
      }
      if (addMedia.length > 0) {
        body.addMedia = addMedia.map((m) => ({
          kind: m.kind,
          mimeType: m.mimeType,
          size: m.size,
        }));
      }

      const response = await fetch("/api/moments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        moment?: { id: string; caption: string | null; occurred_at: string; created_at: string; updated_at: string };
        media?: PatchMedia[];
        signedUploads?: { objectKey: string; uploadUrl: string; kind: "image" | "video"; mimeType: string; size: number }[];
        error?: string;
      };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || "Could not save changes");
      }

      if (payload.signedUploads && payload.signedUploads.length > 0 && addMedia.length > 0) {
        await Promise.all(
          payload.signedUploads.map(async (signed, idx) => {
            const f = addMedia[idx]?.file;
            if (!f) return;
            await uploadSingleFileToR2({ uploadUrl: signed.uploadUrl, file: f });
          }),
        );
      }

      const freshMedia: PatchMedia[] = payload.media ?? media.filter((m) => !removedMediaIds.has(m.id));
      const newKeys = freshMedia
        .filter((m) => !moment.media.find((old) => old.id === m.id))
        .map((m) => m.object_key);

      let newSigned: Record<string, string> = {};
      if (newKeys.length > 0) {
        newSigned = await fetchViewUrls(familyId, newKeys);
        onNewUrls?.(newSigned);
      }

      const allKeys = [...moment.media.map((m) => m.object_key), ...Object.keys(newSigned)];
      const allUrls: Record<string, string> = {};
      await fetchViewUrls(familyId, allKeys)
        .then((u) => Object.assign(allUrls, u))
        .catch(() => {});

      const updatedMoment: TimelineMoment = {
        ...moment,
        caption: payload.moment?.caption ?? (caption.trim() || null),
        occurred_at: payload.moment?.occurred_at ?? occurredAt.toISOString(),
        updated_at: payload.moment?.updated_at ?? new Date().toISOString(),
        media: freshMedia.map((m) => ({
          id: m.id,
          object_key: m.object_key,
          kind: m.kind,
          mime_type: m.mime_type,
        })),
      };

      onSaved(updatedMoment, { ...allUrls, ...newSigned });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save changes");
      setPending(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 px-3 py-4 sm:items-center sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-moment-title"
    >
      <form
        onSubmit={onSubmit}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-xl ring-1 ring-cream-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="edit-moment-title" className="text-2xl font-extrabold text-ink-900">
            Edit memory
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
          <fieldset className="space-y-3">
            <legend className="label">Memory date</legend>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="edit-occurred-date" className="sr-only">Date</label>
                <input
                  id="edit-occurred-date"
                  type="date"
                  className="field"
                  value={customDate}
                  min="2000-01-01"
                  onChange={(e) => setCustomDate(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="edit-occurred-time" className="sr-only">Time</label>
                <input
                  id="edit-occurred-time"
                  type="time"
                  className="field"
                  value={customTime}
                  onChange={(e) => setCustomTime(e.target.value)}
                />
              </div>
            </div>
            {dateError ? (
              <p className="text-base text-clay-600" role="alert">{dateError}</p>
            ) : null}
          </fieldset>

          <div>
            <label htmlFor="edit-caption" className="label">Caption</label>
            <textarea
              id="edit-caption"
              className="field min-h-24"
              maxLength={500}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
          </div>

          <fieldset className="space-y-3">
            <legend className="label">Manage photos/videos</legend>
            <ul className="space-y-3">
              {media.map((item) => {
                const removed = removedMediaIds.has(item.id);
                return (
                  <li
                    key={item.id}
                    className={`flex items-center gap-3 rounded-2xl p-2 ring-1 ring-cream-200 ${
                      removed ? "bg-clay-50 opacity-60" : "bg-cream-50"
                    }`}
                  >
                    <span className="text-sm font-semibold text-ink-700">
                      {item.kind === "video" ? "Video" : `Photo ${item.sort_order + 1}`}
                    </span>
                    <span className="truncate text-sm text-ink-500 flex-1">
                      {item.object_key.split("/").pop()}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRemovedMediaIds((current) => {
                          const next = new Set(current);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          return next;
                        });
                      }}
                      className="btn-danger !min-h-9 !py-2 !px-3 text-base"
                      aria-pressed={removed}
                    >
                      {removed ? "Undo remove" : "Remove"}
                    </button>
                  </li>
                );
              })}
            </ul>

            {remainingImages > 0 ? (
              <div>
                <label htmlFor="edit-add-photos" className="label">
                  Add photos ({remainingImages} more allowed)
                </label>
                <input
                  id="edit-add-photos"
                  type="file"
                  accept={photoAccept}
                  multiple
                  className="field file:mr-3 file:rounded-xl file:border-0 file:bg-cream-200 file:px-3 file:py-2 file:font-semibold"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []).slice(0, remainingImages);
                    setPendingAdd(files);
                  }}
                />
                {pendingAdd.length > 0 ? (
                  <p className="mt-2 text-base text-ink-700">
                    {pendingAdd.length} photo{pendingAdd.length === 1 ? "" : "s"} to add
                  </p>
                ) : null}
              </div>
            ) : null}

            {!existingVideo && !pendingVideo ? (
              <div>
                <label htmlFor="edit-add-video" className="label">Add video (optional)</label>
                <input
                  id="edit-add-video"
                  type="file"
                  accept={videoAccept}
                  className="field file:mr-3 file:rounded-xl file:border-0 file:bg-cream-200 file:px-3 file:py-2 file:font-semibold"
                  onChange={(e) => setPendingVideo(e.target.files?.[0] ?? null)}
                />
              </div>
            ) : pendingVideo ? (
              <p className="text-base text-ink-700">
                Video to add: {pendingVideo.name}
                <button
                  type="button"
                  onClick={() => setPendingVideo(null)}
                  className="ml-3 text-clay-600 underline"
                >
                  Cancel
                </button>
              </p>
            ) : null}
          </fieldset>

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
  );
}
