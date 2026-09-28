"use client";

import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useCallback, useState } from "react";
import { cn } from "@/lib/utils";

interface MediaViewerProps {
  isOpen: boolean;
  onClose: () => void;
  media: { id: string; url: string; kind: "image" | "video" }[];
  initialIndex?: number;
}

export function MediaViewer({ isOpen, onClose, media, initialIndex = 0 }: MediaViewerProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  function logVideoEvent(event: string, mediaId: string) {
    if (process.env.NODE_ENV === "development") {
      console.debug(`[MediaViewer] ${event}`, { mediaId, currentIndex });
    }
  }

  useEffect(() => {
    if (isOpen && process.env.NODE_ENV === "development") {
      console.debug("[MediaViewer] open", { mediaId: media[initialIndex]?.id, mediaCount: media.length });
    }
  }, [initialIndex, isOpen, media]);

  useEffect(() => {
    setCurrentIndex(initialIndex);
  }, [initialIndex]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setCurrentIndex((prev) => Math.max(0, prev - 1));
      if (e.key === "ArrowRight") setCurrentIndex((prev) => Math.min(media.length - 1, prev + 1));
    },
    [onClose, media.length]
  );

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    } else {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, handleKeyDown]);

  useEffect(() => {
    if (!isOpen) return;
    const adjacentIndexes = [currentIndex - 1, currentIndex + 1]
      .filter((index) => index >= 0 && index < media.length);
    const images = adjacentIndexes
      .map((index) => media[index])
      .filter((item): item is { id: string; url: string; kind: "image" | "video" } => item?.kind === "image");
    for (const image of images) {
      const preload = new Image();
      preload.decoding = "async";
      preload.src = image.url;
    }
  }, [currentIndex, isOpen, media]);

  if (!isOpen) return null;

  const current = media[currentIndex];
  if (!current) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink-900/95 backdrop-blur-sm">
      <button
        onClick={onClose}
        className="absolute right-4 top-4 z-[140] rounded-full bg-white/10 p-2 text-white transition-colors hover:bg-white/20 md:right-6 md:top-6"
        aria-label="Close viewer"
      >
        <X className="h-6 w-6" />
      </button>

      {media.length > 1 && (
        <>
          <button
            onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
            disabled={currentIndex === 0}
            className="absolute left-6 z-[110] rounded-full bg-white/10 p-3 text-white transition-colors hover:bg-white/20 disabled:opacity-20"
            aria-label="Previous"
          >
            <ChevronLeft className="h-8 w-8" />
          </button>
          <button
            onClick={() => setCurrentIndex((prev) => Math.min(media.length - 1, prev + 1))}
            disabled={currentIndex === media.length - 1}
            className="absolute right-6 z-[110] rounded-full bg-white/10 p-3 text-white transition-colors hover:bg-white/20 disabled:opacity-20"
            aria-label="Next"
          >
            <ChevronRight className="h-8 w-8" />
          </button>
        </>
      )}

      <div className="h-full w-full p-4 md:p-12">
        <div className="flex h-full w-full items-center justify-center">
          {current.kind === "video" ? (
            <video
              src={current.url}
              controls
              autoPlay
              preload="metadata"
              playsInline
              onLoadStart={() => logVideoEvent("VIDEO_LOADSTART", current.id)}
              onLoadedMetadata={() => logVideoEvent("VIDEO_LOADEDMETADATA", current.id)}
              onCanPlay={() => logVideoEvent("VIDEO_CANPLAY", current.id)}
              onPlaying={() => logVideoEvent("VIDEO_PLAYING", current.id)}
              onWaiting={() => logVideoEvent("VIDEO_WAITING", current.id)}
              onStalled={() => logVideoEvent("VIDEO_STALLED", current.id)}
              onSuspend={() => logVideoEvent("VIDEO_SUSPEND", current.id)}
              onAbort={() => logVideoEvent("VIDEO_ABORT", current.id)}
              onEmptied={() => logVideoEvent("VIDEO_EMPTIED", current.id)}
              onError={() => logVideoEvent("VIDEO_ERROR", current.id)}
              className="max-h-full max-w-full rounded-lg"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.url}
              alt=""
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            />
          )}
        </div>
      </div>

      {media.length > 1 && (
        <div className="absolute bottom-8 left-0 right-0 flex justify-center gap-2">
          {media.map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrentIndex(i)}
              className={cn(
                "h-1.5 w-1.5 rounded-full transition-all",
                i === currentIndex ? "w-4 bg-white" : "bg-white/40"
              )}
              aria-label={`Go to media ${i + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

