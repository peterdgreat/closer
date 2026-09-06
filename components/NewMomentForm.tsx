"use client";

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

export function NewMomentForm({ familyId, childId }: { familyId: string; childId: string }) {
  const router = useRouter();
  const [caption, setCaption] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const photoAccept = IMAGE_MIME_TYPES.join(",");
  const videoAccept = VIDEO_MIME_TYPES.join(",");
  const helper = useMemo(
    () => `Up to ${MAX_IMAGES_PER_MOMENT} photos (15 MB each) and one video (80 MB).`,
    [],
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (photos.length === 0 && !video) {
      setError("Add at least one photo or a video.");
      return;
    }

    for (const photo of photos) {
      const problem = validateUpload("moment_image", photo.type, photo.size);
      if (problem) {
        setError(problem);
        return;
      }
    }
    if (video) {
      const problem = validateUpload("moment_video", video.type, video.size);
      if (problem) {
        setError(problem);
        return;
      }
    }

    setPending(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setPending(false);
      setError("Please sign in again.");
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

      router.replace("/home");
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this moment");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-5">
      <div>
        <label htmlFor="photos" className="label">
          Photos
        </label>
        <input
          id="photos"
          type="file"
          accept={photoAccept}
          multiple
          className="field file:mr-3 file:rounded-xl file:border-0 file:bg-cream-200 file:px-3 file:py-2 file:font-semibold"
          onChange={(event) => {
            const next = Array.from(event.target.files ?? []).slice(0, MAX_IMAGES_PER_MOMENT);
            setPhotos(next);
          }}
        />
      </div>
      <div>
        <label htmlFor="video" className="label">
          Video (optional)
        </label>
        <input
          id="video"
          type="file"
          accept={videoAccept}
          className="field file:mr-3 file:rounded-xl file:border-0 file:bg-cream-200 file:px-3 file:py-2 file:font-semibold"
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            setVideo(file && MAX_VIDEOS_PER_MOMENT >= 1 ? file : null);
          }}
        />
        <p className="mt-2 text-base text-ink-700">{helper}</p>
      </div>
      <div>
        <label htmlFor="caption" className="label">
          Caption (optional)
        </label>
        <textarea
          id="caption"
          className="field min-h-24"
          maxLength={500}
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
        />
      </div>
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? "Sharing…" : "Share with family"}
      </button>
      {error ? (
        <p className="text-lg text-clay-600" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
