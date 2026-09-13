"use client";

import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { uploadFilesToR2 } from "@/lib/upload-client";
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
  
  const [caption, setCaption] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [occurred, setOccurred] = useState<OccurredState>({ preset: "today" });
  const [dateError, setDateError] = useState<string | null>(null);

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
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setPending(false);
      setError("Please sign in again.");
      showToast("Please sign in again.", "error");
      return;
    }

    try {
      const files = [
        ...photos.map((file) => ({ file, kind: "moment_image" as const })),
        ...(video ? [{ file: video, kind: "moment_video" as const }] : []),
      ];
      const uploaded = await uploadFilesToR2({ familyId, files });

      const { data: moment, error: momentError } = await supabase
        .from("moments")
        .insert({
          family_id: familyId,
          child_id: childId,
          creator_id: user.id,
          caption: caption.trim() || null,
          occurred_at: occurredAt.toISOString(),
        })
        .select("id")
        .single();
      if (momentError || !moment) throw momentError ?? new Error("Could not save moment");

      const mediaRows = uploaded.map((item, index) => ({
        moment_id: moment.id,
        family_id: familyId,
        object_key: item.objectKey,
        kind: item.kind === "moment_video" ? ("video" as const) : ("image" as const),
        mime_type: item.mimeType,
        byte_size: item.size,
        sort_order: index,
      }));

      const { error: mediaError } = await supabase.from("media").insert(mediaRows);
      if (mediaError) throw mediaError;

      showToast("Memory shared successfully!");
      router.replace("/home");
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this moment");
      showToast(saveError instanceof Error ? saveError.message : "Could not save this moment", "error");
      setPending(false);
    }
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
        <h1 className="text-3xl font-black tracking-tight text-ink-900">Add a memory</h1>
      </div>

      <form onSubmit={onSubmit} className="mt-8 space-y-8">
        <section className="space-y-4">
          <label className="label">Photos & Video</label>
          <div className="grid grid-cols-3 gap-3">
            {photoPreviews.map((src, i) => (
              <div key={i} className="relative aspect-square overflow-hidden rounded-2xl bg-cream-100 ring-1 ring-cream-200">
                <img src={src} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos(prev => prev.filter((_, idx) => idx !== i))}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink-900/50 text-white backdrop-blur-sm"
                >
                  <X className="h-3 w-3" />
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
                  onClick={() => setVideo(null)}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink-900/50 text-white backdrop-blur-sm"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            {(photos.length < MAX_IMAGES_PER_MOMENT || (!video && MAX_VIDEOS_PER_MOMENT > 0)) && (
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-cream-300 bg-cream-50 text-ink-500 transition-colors hover:border-forest-600 hover:text-forest-700">
                <Camera className="mb-2 h-6 w-6" />
                <span className="text-[10px] font-black uppercase tracking-wider">Add</span>
                <input
                  type="file"
                  accept={`${photoAccept},${videoAccept}`}
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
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
          disabled={pending}
          className="btn-primary w-full gap-2 shadow-premium hover:shadow-premium-hover"
        >
          <Send className="h-5 w-5" />
          {pending ? "Sharing with family..." : "Share with family"}
        </button>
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

import { useEffect } from "react";
