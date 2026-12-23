"use client";

import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";

interface MediaViewerProps {
  currentId: string;
  onSelect: (id: string) => void;
  suspended: boolean;
  onClose: () => void;
  onUnavailable?: () => void;
  media: { id: string; url: string; kind: "image" | "video" }[];
}

export function MediaViewer({ currentId, onSelect, suspended, onClose, onUnavailable, media }: MediaViewerProps) {
  const currentIndex = media.findIndex((item) => item.id === currentId);
  const current = media[currentIndex];

  useEffect(() => {
    if (!current || suspended) return;
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (event.target instanceof HTMLElement && event.target.closest("input, textarea, video, [contenteditable]"))
      )
        return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const next = media[currentIndex + (event.key === "ArrowLeft" ? -1 : 1)];
      if (next) onSelect(next.id);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, currentIndex, media, onSelect, suspended]);

  useEffect(() => {
    if (!current || suspended) return;
    const adjacentIndexes = [currentIndex - 1, currentIndex + 1].filter((index) => index >= 0 && index < media.length);
    const images = adjacentIndexes
      .map((index) => media[index])
      .filter((item): item is { id: string; url: string; kind: "image" | "video" } => item?.kind === "image");
    for (const image of images) {
      const preload = new Image();
      preload.decoding = "async";
      preload.src = image.url;
    }
  }, [current, currentIndex, media, suspended]);

  if (!current) return null;

  return (
    <div className="fixed inset-x-0 top-[var(--viewer-top)] bottom-[var(--keyboard-bottom)] z-[100] flex items-center justify-center bg-ink-900/95 backdrop-blur-sm">
      <span className="sr-only" role="status">
        {current.kind === "video" ? "Video" : "Photo"} {currentIndex + 1} of {media.length}
      </span>
      <button
        autoFocus
        onClick={onClose}
        className="absolute right-4 top-[max(12px,env(safe-area-inset-top))] z-[140] md:mr-[var(--panel-width)] rounded-full bg-ink-900/90 p-[12px] text-white transition-colors hover:bg-black md:right-6 md:top-6"
        aria-label="Close viewer"
      >
        <X className="h-[24px] w-[24px]" />
      </button>

      {media.length > 1 && (
        <>
          <button
            onClick={() => onSelect(media[currentIndex - 1].id)}
            disabled={currentIndex === 0}
            className="absolute left-2 top-[calc((100%-var(--comments-height))/2-22px)] -translate-y-1/2 md:left-6 md:top-1/2 z-[110] rounded-full bg-ink-900/90 p-[12px] text-white transition-colors hover:bg-black disabled:invisible"
            aria-label="Previous"
          >
            <ChevronLeft className="h-[28px] w-[28px]" />
          </button>
          <button
            onClick={() => onSelect(media[currentIndex + 1].id)}
            disabled={currentIndex === media.length - 1}
            className="absolute right-2 top-[calc((100%-var(--comments-height))/2-22px)] -translate-y-1/2 md:right-6 md:top-1/2 z-[110] md:mr-[var(--panel-width)] rounded-full bg-ink-900/90 p-[12px] text-white transition-colors hover:bg-black disabled:invisible"
            aria-label="Next"
          >
            <ChevronRight className="h-[28px] w-[28px]" />
          </button>
        </>
      )}

      <div className="h-full w-full p-4 pb-[calc(var(--comments-height)+44px)] md:p-12 md:pr-[calc(var(--panel-width)+1rem)]">
        <div className="flex h-full w-full items-center justify-center">
          {current.kind === "video" ? (
            <video
              key={current.id}
              src={current.url}
              controls
              autoPlay
              preload="metadata"
              playsInline
              aria-label={`Video ${currentIndex + 1} of ${media.length}`}
              onError={onUnavailable}
              className="max-h-full max-w-full rounded-lg"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={current.id}
              src={current.url}
              alt={`Family photo ${currentIndex + 1} of ${media.length}`}
              onError={onUnavailable}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            />
          )}
        </div>
      </div>

      {media.length > 1 && (
        <div className="absolute bottom-[var(--comments-height)] left-0 right-0 flex [justify-content:safe_center] overflow-x-auto bg-ink-900 md:bottom-2 md:right-[var(--panel-width)]">
          {media.map((item, i) => (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={cn(
                "grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full",
                i === currentIndex ? "text-white" : "text-white/75 hover:text-white",
              )}
              aria-current={i === currentIndex}
              aria-label={`Go to media ${i + 1}`}
            >
              <span
                className={cn(
                  "rounded-full border-2 border-current",
                  i === currentIndex ? "h-3 w-3 bg-current" : "h-2.5 w-2.5",
                )}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
