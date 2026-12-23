"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { checkExactDuplicates } from "@/lib/upload-client";
import { hashFileSha256 } from "@/lib/content-hash";
import { useMemoryUploadQueue } from "@/components/MemoryUploadQueue";
import {
  IMAGE_MIME_TYPES,
  MAX_IMAGES_PER_MOMENT,
  MAX_VIDEOS_PER_MOMENT,
  VIDEO_MIME_TYPES,
  validateUpload,
} from "@/lib/media";
import {
  OccurredPreset,
  occurredAtValidationMessage,
  presetDate,
  validateOccurredAt,
} from "@/lib/age";

type OccurredState =
  | { preset: Exclude<OccurredPreset, "custom">; customDate?: never; customTime?: never }
  | { preset: "custom"; customDate: string; customTime: string };

import { Toast, useToast } from "@/components/ui/Toast";
import { Camera, Video, X, ChevronLeft, Calendar, Clock, Send } from "lucide-react";
import { cn } from "@/lib/utils";

type DuplicateChoice = {
  index: number;
  kind: "batch" | "archive";
  existingDate?: string;
  include: boolean;
};

export function NewMomentForm({
  familyId,
  childId,
  childDateOfBirth,
  childName,
}: {
  familyId: string;
  childId: string;
  childDateOfBirth: string;
  childName: string;
}) {
  const router = useRouter();
  const { toast, showToast, hideToast } = useToast();
  const { enqueue, ready: queueReady } = useMemoryUploadQueue();
  
  const [caption, setCaption] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [occurred, setOccurred] = useState<OccurredState>({ preset: "today" });
  const [dateError, setDateError] = useState<string | null>(null);
  const [hashProgress, setHashProgress] = useState<string | null>(null);
  const [duplicateChoices, setDuplicateChoices] = useState<DuplicateChoice[] | null>(null);
  const [duplicateCheckFailed, setDuplicateCheckFailed] = useState(false);
  const [continueWithoutArchiveCheck, setContinueWithoutArchiveCheck] = useState(false);
  const hashesRef = useRef(new Map<File, string>());

  const photoPreviews = useMemo(() => photos.map(f => URL.createObjectURL(f)), [photos]);
  const videoPreview = useMemo(() => video ? URL.createObjectURL(video) : null, [video]);

  // Cleanup URLs
  useEffect(() => {
    return () => {
      photoPreviews.forEach(URL.revokeObjectURL);
      if (videoPreview) URL.revokeObjectURL(videoPreview);
    };
  }, [photoPreviews, videoPreview]);

  const photoAccept = IMAGE_MIME_TYPES.join(",");
  const videoAccept = VIDEO_MIME_TYPES.join(",");

  function resolveOccurredAt(): Date {
    if (occurred.preset === "today") return presetDate("today");
    if (occurred.preset === "yesterday") return presetDate("yesterday");
    const d = new Date(occurred.customDate + "T" + occurred.customTime);
    if (Number.isNaN(d.getTime())) return presetDate("today");
    return d;
  }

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

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDateError(null);

    if (photos.length === 0 && !video) {
      showToast("Add at least one photo or a video.", "error");
      return;
    }

    for (const photo of photos) {
      const problem = validateUpload("moment_image", photo.type, photo.size);
      if (problem) {
        setError(problem);
        showToast(problem, "error");
        return;
      }
    }
    if (video) {
      const problem = validateUpload("moment_video", video.type, video.size);
      if (problem) {
        setError(problem);
        showToast(problem, "error");
        return;
      }
    }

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

    setPending(true);
    try {
      const files = [
        ...photos.map((file) => ({ file, kind: "moment_image" as const })),
        ...(video ? [{ file: video, kind: "moment_video" as const }] : []),
      ];
      const fileHashes: string[] = [];
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index].file;
        let hash = hashesRef.current.get(file);
        if (!hash) {
          setHashProgress(`Checking file ${index + 1} of ${files.length}...`);
          hash = await hashFileSha256(file);
          hashesRef.current.set(file, hash);
        }
        fileHashes.push(hash);
      }

      if (duplicateChoices === null && !continueWithoutArchiveCheck) {
        const firstIndex = new Map<string, number>();
        const choices: DuplicateChoice[] = [];
        for (let index = 0; index < fileHashes.length; index += 1) {
          if (firstIndex.has(fileHashes[index])) {
            choices.push({ index, kind: "batch", include: false });
          } else {
            firstIndex.set(fileHashes[index], index);
          }
        }

        let archiveMatches: Record<string, { occurredAt: string; momentId: string }>;
        try {
          setHashProgress("Checking Memory Lane for exact duplicates...");
          archiveMatches = await checkExactDuplicates({ familyId, childId, hashes: fileHashes });
        } catch {
          setDuplicateCheckFailed(true);
          setHashProgress(null);
          setPending(false);
          setError("We couldn't check for previously added memories.");
          return;
        }
        for (let index = 0; index < fileHashes.length; index += 1) {
          const existing = archiveMatches[fileHashes[index]];
          if (existing && !choices.some((choice) => choice.index === index)) {
            choices.push({ index, kind: "archive", existingDate: existing.occurredAt, include: false });
          }
        }
        if (choices.length > 0) {
          setDuplicateChoices(choices);
          setDuplicateCheckFailed(false);
          setHashProgress(null);
          setPending(false);
          return;
        }
      }

      const skippedIndices = new Set((duplicateChoices ?? []).filter((choice) => !choice.include).map((choice) => choice.index));
      const selected = files.flatMap((entry, index) => skippedIndices.has(index)
        ? []
        : [{ id: globalThis.crypto.randomUUID(), file: entry.file, contentHash: fileHashes[index] }]);
      if (selected.length === 0) {
        setError("All selected files are skipped. Choose a file to add anyway or select another.");
        setPending(false);
        setHashProgress(null);
        return;
      }

      await enqueue({
        familyId,
        childId,
        groups: [{ occurredAt, caption: caption.trim() || undefined, items: selected }],
      });
      showToast("Adding your memory...");
      router.replace("/home");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this moment");
      showToast(saveError instanceof Error ? saveError.message : "Could not save this moment", "error");
      setPending(false);
    } finally {
      setHashProgress(null);
    }
  }

  function resetDuplicateReview() {
    setDuplicateChoices(null);
    setDuplicateCheckFailed(false);
    setContinueWithoutArchiveCheck(false);
    setError(null);
  }

  async function retryDuplicateCheck() {
    setPending(true);
    const files = [
      ...photos.map((file) => ({ file, kind: "moment_image" as const })),
      ...(video ? [{ file: video, kind: "moment_video" as const }] : []),
    ];
    try {
      const hashes: string[] = [];
      for (let index = 0; index < files.length; index += 1) {
        let hash = hashesRef.current.get(files[index].file);
        if (!hash) {
          hash = await hashFileSha256(files[index].file);
          hashesRef.current.set(files[index].file, hash);
        }
        hashes.push(hash);
      }
      const archiveMatches = await checkExactDuplicates({ familyId, childId, hashes });
      const choices: DuplicateChoice[] = [];
      const seen = new Set<string>();
      hashes.forEach((hash, index) => {
        if (seen.has(hash)) choices.push({ index, kind: "batch", include: false });
        else seen.add(hash);
        const existing = archiveMatches[hash];
        if (existing && !choices.some((choice) => choice.index === index)) {
          choices.push({ index, kind: "archive", existingDate: existing.occurredAt, include: false });
        }
      });
      setDuplicateChoices(choices);
      setDuplicateCheckFailed(false);
      setError(null);
    } catch {
      setError("We couldn't check for previously added memories.");
    } finally {
      setPending(false);
    }
  }

  async function continueAfterLookupFailure() {
    const files = [...photos, ...(video ? [video] : [])];
    const hashes: string[] = [];
    for (const file of files) {
      let hash = hashesRef.current.get(file);
      if (!hash) {
        hash = await hashFileSha256(file);
        hashesRef.current.set(file, hash);
      }
      hashes.push(hash);
    }
    const seen = new Set<string>();
    const batchDuplicates: DuplicateChoice[] = [];
    hashes.forEach((hash, index) => {
      if (seen.has(hash)) batchDuplicates.push({ index, kind: "batch", include: false });
      else seen.add(hash);
    });
    setDuplicateChoices(batchDuplicates);
    setContinueWithoutArchiveCheck(true);
    setDuplicateCheckFailed(false);
    setError(null);
  }

  return (
    <div className="px-5 py-8 pb-32">
      <div className="flex items-center gap-4">
        <Link
          href="/home"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-ink-700 shadow-sm ring-1 ring-cream-200 transition-transform motion-safe:active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-3xl font-black tracking-tight text-ink-900">Add a memory</h1>
      </div>

      <form onSubmit={onSubmit} className="mt-8 space-y-8">
        <section className="space-y-4">
          <label className="label">Photos & Video</label>
          <div className="grid grid-cols-3 gap-3">
            {photoPreviews.map((src, i) => (
              <div key={i} className="relative aspect-square overflow-hidden rounded-2xl bg-cream-100 ring-1 ring-cream-200">
                {/* Local blob URLs cannot pass through the Next image optimizer. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  aria-label={`Remove photo ${i + 1}`}
                  onClick={() => { setPhotos(prev => prev.filter((_, idx) => idx !== i)); resetDuplicateReview(); }}
                  className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-ink-900/80 text-white backdrop-blur-sm"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            ))}
            {videoPreview && (
              <div className="relative aspect-square overflow-hidden rounded-2xl bg-black ring-1 ring-cream-200">
                <video src={videoPreview} className="h-full w-full object-cover opacity-60" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <Video className="h-6 w-6 text-white" />
                </div>
                <button
                  type="button"
                  aria-label="Remove video"
                  onClick={() => { setVideo(null); resetDuplicateReview(); }}
                  className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-ink-900/80 text-white backdrop-blur-sm"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            )}
            {(photos.length < MAX_IMAGES_PER_MOMENT || (!video && MAX_VIDEOS_PER_MOMENT > 0)) && (
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-cream-300 bg-cream-50 text-ink-500 transition-colors hover:border-forest-600 hover:text-forest-700">
                <Camera className="mb-2 h-6 w-6" />
                <span className="text-sm font-bold">Add</span>
                <input
                  type="file"
                  accept={`${photoAccept},${videoAccept}`}
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    resetDuplicateReview();
                    const newPhotos = files.filter(f =>
                      IMAGE_MIME_TYPES.includes(f.type as (typeof IMAGE_MIME_TYPES)[number])
                    );
                    const newVideos = files.filter(f =>
                      VIDEO_MIME_TYPES.includes(f.type as (typeof VIDEO_MIME_TYPES)[number])
                    );
                    
                    if (newPhotos.length > 0) {
                      setPhotos(prev => [...prev, ...newPhotos].slice(0, MAX_IMAGES_PER_MOMENT));
                    }
                    if (newVideos.length > 0 && !video) {
                      setVideo(newVideos[0]);
                    }
                  }}
                />
              </label>
            )}
          </div>
          <p className="text-xs font-bold text-ink-500">
            Up to {MAX_IMAGES_PER_MOMENT} photos and 1 video.
          </p>
        </section>

        <section className="space-y-4">
          <label htmlFor="caption" className="label">What happened?</label>
          <textarea
            id="caption"
            placeholder="Write a little story about this moment..."
            className="field min-h-32 text-balance"
            maxLength={500}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
        </section>

        <section className="space-y-4">
          <label className="label">When did this happen?</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { preset: "today" as const, label: "Today" },
              { preset: "yesterday" as const, label: "Yesterday" },
              { preset: "custom" as const, label: "Other" },
            ].map((opt) => {
              const selected = occurred.preset === opt.preset;
              return (
                <button
                  key={opt.preset}
                  type="button"
                  onClick={() => {
                    if (opt.preset === "custom") {
                      setOccurred({
                        preset: "custom",
                        customDate: toLocalDateInputValue(new Date()),
                        customTime: toLocalTimeInputValue(new Date()),
                      });
                    } else {
                      setOccurred({ preset: opt.preset });
                    }
                  }}
                  className={cn(
                    "flex min-h-tap flex-col items-center justify-center rounded-2xl border transition-all",
                    selected 
                      ? "border-forest-700 bg-forest-700 text-white shadow-premium" 
                      : "border-cream-200 bg-white text-ink-700 hover:border-cream-300"
                  )}
                >
                  <span className="text-base font-bold">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {occurred.preset === "custom" && (
            <div className="grid grid-cols-2 gap-3 animate-in fade-in slide-in-from-top-2">
              <div className="relative">
                <Calendar className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                <input
                  type="date"
                  className="field pl-11"
                  value={occurred.customDate}
                  max={toLocalDateInputValue(new Date())}
                  onChange={(e) => setOccurred({ ...occurred, customDate: e.target.value })}
                />
              </div>
              <div className="relative">
                <Clock className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
                <input
                  type="time"
                  className="field pl-11"
                  value={occurred.customTime}
                  onChange={(e) => setOccurred({ ...occurred, customTime: e.target.value })}
                />
              </div>
            </div>
          )}
          {dateError && (
            <p className="text-sm font-bold text-clay-600" role="alert">{dateError}</p>
          )}
        </section>

        <button
          type="submit"
          disabled={!queueReady || pending || duplicateChoices !== null && duplicateChoices.length > 0 && duplicateChoices.every((choice) => !choice.include)}
          className="btn-primary w-full gap-2 shadow-premium hover:shadow-premium-hover"
        >
          <Send className="h-5 w-5" />
          {pending ? hashProgress ?? "Checking files..." : !queueReady ? "Restoring unfinished uploads..." : "Share with family"}
        </button>
      </form>

      {duplicateCheckFailed && (
        <div className="mt-4 border-l-4 border-clay-500 bg-clay-50 px-4 py-3" role="alert">
          <p className="text-sm font-bold text-ink-900">We couldn&apos;t check for previously added memories.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void retryDuplicateCheck()} className="min-h-11 rounded-lg px-3 text-sm font-bold text-forest-800 hover:bg-white">Try again</button>
            <button type="button" onClick={() => void continueAfterLookupFailure()} className="min-h-11 rounded-lg px-3 text-sm font-bold text-ink-700 hover:bg-white">Continue without checking</button>
          </div>
          {continueWithoutArchiveCheck && <p className="mt-1 text-xs text-ink-700">Previously added files may be uploaded again. Duplicates inside this selection remain skipped.</p>}
        </div>
      )}
      {continueWithoutArchiveCheck && !duplicateCheckFailed && <p className="mt-3 text-sm font-semibold text-clay-700" role="status">Archive duplicate checking was skipped. Previously added files may be uploaded again.</p>}

      {duplicateChoices && duplicateChoices.length > 0 && (
        <section className="mt-4 border-l-4 border-clay-500 bg-white px-4 py-4" aria-labelledby="single-duplicate-heading">
          <h2 id="single-duplicate-heading" className="font-extrabold text-ink-900">{duplicateChoices.length} exact duplicate{duplicateChoices.length === 1 ? "" : "s"} found</h2>
          <p className="mt-1 text-sm text-ink-700">Duplicates are skipped unless you choose to add them anyway.</p>
          <ul className="mt-2 space-y-2">
            {duplicateChoices.map((choice) => (
              <li key={choice.index} className="flex flex-wrap items-center justify-between gap-2 border-t border-cream-200 py-2 text-sm">
                <span className="font-semibold text-ink-700">{choice.kind === "batch" ? "Repeated in this selection" : `Already in ${childName}’s Memory Lane${choice.existingDate ? ` · ${new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric", year: "numeric" }).format(new Date(choice.existingDate))}` : ""}`}</span>
                {choice.kind === "archive" && choice.existingDate && <Link href={`/home?year=${new Date(choice.existingDate).getUTCFullYear()}&month=${new Date(choice.existingDate).getUTCMonth() + 1}`} className="inline-flex min-h-11 items-center font-bold text-forest-800">View existing month</Link>}
                <button type="button" onClick={() => setDuplicateChoices((current) => current?.map((item) => item.index === choice.index ? { ...item, include: !item.include } : item) ?? null)} className="min-h-11 rounded-lg border border-cream-300 px-3 font-bold text-forest-800 hover:bg-forest-50">{choice.include ? "Skip" : "Add anyway"}</button>
                <span className="text-xs font-bold text-ink-500">{choice.include ? "Will be added" : "Skipped"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {toast && (
        <Toast 
          message={toast.message} 
          type={toast.type} 
          onClose={hideToast} 
        />
      )}
      {error && <p className="mt-3 text-sm font-bold text-clay-700" role="alert">{error}</p>}
    </div>
  );
}
