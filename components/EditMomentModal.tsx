"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { TimelineMoment } from "@/components/Timeline";
import { fetchViewUrls, uploadSingleFileToR2 } from "@/lib/upload-client";
import { hashFileSha256 } from "@/lib/content-hash";
import { fetchApi } from "@/lib/api-client";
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

import { Toast, useToast } from "@/components/ui/Toast";
import { X, Calendar, Clock, Trash2, Plus, Camera, Video, Save } from "lucide-react";
import { cn } from "@/lib/utils";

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
  const { toast, showToast, hideToast } = useToast();
  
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
      const msg = occurredAtValidationMessage(validation, childName);
      if (!msg) return;
      setDateError(msg);
      showToast(msg, "error");
      return;
    }

    const totalMediaAfterRemove = media.filter((m) => !removedMediaIds.has(m.id)).length +
      pendingAdd.length + (pendingVideo ? 1 : 0);
    if (totalMediaAfterRemove === 0) {
      showToast("A memory must keep at least one photo or video.", "error");
      return;
    }

    for (const file of pendingAdd) {
      const bad = validateUpload("moment_image", file.type, file.size);
      if (bad) {
        showToast(bad, "error");
        return;
      }
    }
    if (pendingVideo) {
      const bad = validateUpload("moment_video", pendingVideo.type, pendingVideo.size);
      if (bad) {
        showToast(bad, "error");
        return;
      }
    }

    setPending(true);
    try {
      const pendingFiles: {
        kind: "moment_image" | "moment_video";
        mimeType: string;
        size: number;
        file: File;
      }[] = [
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
        const addMedia: (typeof pendingFiles[number] & { contentHash: string })[] = [];
        for (const entry of pendingFiles) {
          addMedia.push({ ...entry, contentHash: await hashFileSha256(entry.file) });
        }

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
          contentHash: m.contentHash,
          hashAlgorithm: "sha256",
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

      let fingerprintsSaved = true;
      if (payload.signedUploads && payload.signedUploads.length > 0 && addMedia.length > 0) {
        await Promise.all(
          payload.signedUploads.map(async (signed, idx) => {
            const f = addMedia[idx]?.file;
            if (!f) return;
            await uploadSingleFileToR2({ uploadUrl: signed.uploadUrl, file: f });
          }),
        );
        const uploadedFingerprints = payload.signedUploads.flatMap((signed, index) => {
          const item = addMedia[index];
          const row = payload.media?.find((mediaItem) => mediaItem.object_key === signed.objectKey);
          return item && row ? [{ mediaId: row.id, contentHash: item.contentHash }] : [];
        });
        if (uploadedFingerprints.length > 0) {
          fingerprintsSaved = await fetchApi("/api/media/fingerprints", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ momentId: moment.id, items: uploadedFingerprints }),
          }, "Could not save duplicate protection").then(() => true).catch(() => false);
        }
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
          placeholder_data_url: null,
        })),
      };

      showToast(fingerprintsSaved
        ? "Memory updated successfully!"
        : "Memory saved. Duplicate checking may not recognize its new files yet.", fingerprintsSaved ? "success" : "error");
      onSaved(updatedMoment, { ...allUrls, ...newSigned });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save changes");
      showToast(saveError instanceof Error ? saveError.message : "Could not save changes", "error");
      setPending(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-ink-900/60 px-0 sm:items-center sm:px-4 sm:py-8 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-moment-title"
      onClick={onClose}
    >
      <form
        onSubmit={onSubmit}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[2.5rem] bg-cream-50 p-6 pb-12 shadow-2xl ring-1 ring-cream-200 sm:rounded-[2.5rem] sm:pb-8 animate-in slide-in-from-bottom duration-300"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 sticky top-0 bg-cream-50 z-10 pb-4">
          <h2 id="edit-moment-title" className="text-2xl font-black text-ink-900">
            Edit memory
          </h2>
          <button
            type="button"
            ref={cancelRef}
            onClick={onClose}
            disabled={pending}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-ink-700 shadow-sm ring-1 ring-cream-200 transition-transform active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-8">
          <section className="space-y-4">
            <label className="label">Memory date</label>
            <div className="grid grid-cols-2 gap-3">
              <div className="relative">
                <Calendar className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                <input
                  type="date"
                  className="field pl-11"
                  value={customDate}
                  min="2000-01-01"
                  onChange={(e) => setCustomDate(e.target.value)}
                />
              </div>
              <div className="relative">
                <Clock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                <input
                  type="time"
                  className="field pl-11"
                  value={customTime}
                  onChange={(e) => setCustomTime(e.target.value)}
                />
              </div>
            </div>
            {dateError && (
              <p className="text-sm font-bold text-clay-600" role="alert">{dateError}</p>
            )}
          </section>

          <section className="space-y-4">
            <label htmlFor="edit-caption" className="label">Caption</label>
            <textarea
              id="edit-caption"
              className="field min-h-32 text-balance"
              maxLength={500}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
          </section>

          <section className="space-y-4">
            <label className="label">Manage photos & video</label>
            <div className="grid grid-cols-3 gap-3">
              {media.map((item) => {
                const removed = removedMediaIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "relative aspect-square overflow-hidden rounded-2xl ring-1 transition-all",
                      removed 
                        ? "bg-clay-50 ring-clay-200 opacity-40 scale-95" 
                        : "bg-white ring-cream-200 shadow-sm"
                    )}
                  >
                    <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center">
                      {item.kind === "video" ? (
                        <Video className={cn("h-6 w-6 mb-1", removed ? "text-clay-600" : "text-forest-700")} />
                      ) : (
                        <Camera className={cn("h-6 w-6 mb-1", removed ? "text-clay-600" : "text-forest-700")} />
                      )}
                      <span className={cn("text-[8px] font-black uppercase tracking-widest truncate w-full px-1", removed ? "text-clay-700" : "text-ink-500")}>
                        {item.object_key.split("/").pop()}
                      </span>
                    </div>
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
                      className={cn(
                        "absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full shadow-sm transition-colors",
                        removed 
                          ? "bg-forest-700 text-white" 
                          : "bg-clay-600 text-white"
                      )}
                    >
                      {removed ? <Plus className="h-3 w-3" /> : <Trash2 className="h-3 w-3" />}
                    </button>
                  </div>
                );
              })}
              
              {remainingImages > 0 && (
                <label className="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-cream-300 bg-white text-ink-500 transition-colors hover:border-forest-600 hover:text-forest-700">
                  <Camera className="mb-2 h-5 w-5" />
                  <span className="text-[10px] font-black uppercase tracking-wider">Add</span>
                  <input
                    type="file"
                    accept={photoAccept}
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []).slice(0, remainingImages);
                      setPendingAdd(files);
                    }}
                  />
                </label>
              )}
            </div>
            {(pendingAdd.length > 0 || pendingVideo) && (
              <div className="rounded-2xl bg-forest-50 p-4 ring-1 ring-forest-200">
                <p className="text-xs font-bold text-forest-800">
                  {pendingAdd.length > 0 && `${pendingAdd.length} photos to add. `}
                  {pendingVideo && "1 video to add."}
                </p>
              </div>
            )}
          </section>

          <div className="pt-4 space-y-3">
            <button
              type="submit"
              disabled={pending}
              className="btn-primary w-full gap-2 shadow-premium hover:shadow-premium-hover"
            >
              <Save className="h-5 w-5" />
              {pending ? "Saving changes..." : "Save changes"}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="btn-ghost w-full"
            >
              Cancel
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
    </div>
  );
}
