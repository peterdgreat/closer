"use client";

import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useCallback, useState } from "react";
import { cn } from "@/lib/utils";

interface MediaViewerProps {
  isOpen: boolean;
  onClose: () => void;
  onUnavailable?: () => void;
  media: { id: string; url: string; kind: "image" | "video" }[];
  initialIndex?: number;
}

export function MediaViewer({ isOpen, onClose, onUnavailable, media, initialIndex = 0 }: MediaViewerProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, [isOpen]);

  useEffect(() => {
    setCurrentIndex(initialIndex);
  }, [initialIndex, isOpen]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLVideoElement || e.defaultPrevented) return;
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
        autoFocus
        onClick={onClose}
        className="absolute right-4 top-4 z-[140] md:mr-[22rem] rounded-full bg-white/10 p-2 text-white transition-colors hover:bg-white/20 md:right-6 md:top-6"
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
            className="absolute right-6 z-[110] md:mr-[22rem] rounded-full bg-white/10 p-3 text-white transition-colors hover:bg-white/20 disabled:opacity-20"
            aria-label="Next"
          >
            <ChevronRight className="h-8 w-8" />
          </button>
        </>
      )}

      <div className="h-full w-full p-4 pb-[48vh] md:p-12 md:pr-[23rem]">
        <div className="flex h-full w-full items-center justify-center">
          {current.kind === "video" ? (
            <video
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
        <div className="absolute bottom-[48vh] left-0 right-0 flex flex-wrap justify-center md:bottom-2 md:right-[22rem]">
          {media.map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrentIndex(i)}
              className={cn(
                "h-11 w-11 rounded-full border-[17px] border-transparent bg-clip-padding transition-all",
                i === currentIndex ? "bg-white" : "bg-white/40"
              )}
              aria-current={i === currentIndex}
              aria-label={`Go to media ${i + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

