"use client";

import { useEffect, useRef, useState } from "react";

export function DeleteMomentDialog({
  open,
  momentCaption,
  mediaCount,
  onClose,
  onConfirm,
}: {
  open: boolean;
  momentCaption: string | null;
  mediaCount: number;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      setPending(false);
      setError(null);
      setTimeout(() => cancelRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && open) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleConfirm() {
    setError(null);
    setPending(true);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this memory");
      setPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 px-3 py-6 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-moment-title"
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl ring-1 ring-cream-200"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="delete-moment-title"
          className="text-2xl font-extrabold text-ink-900"
        >
          Delete this memory?
        </h2>
        <div className="mt-4 space-y-3 text-lg text-ink-700">
          <p>
            This will remove the{" "}
            <span className="font-semibold">
              {mediaCount} {mediaCount === 1 ? "photo/video" : "photos/videos"}
            </span>
            , comments, and reactions associated with this memory.
          </p>
          {momentCaption ? (
            <p className="rounded-2xl bg-cream-50 p-3 text-base italic">
              &ldquo;{momentCaption}&rdquo;
            </p>
          ) : null}
          <p className="text-clay-600">
            This cannot be undone.
          </p>
        </div>

        {error ? (
          <p className="mt-4 text-lg text-clay-600" role="alert">
            {error}
          </p>
        ) : null}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            className="btn-secondary w-full sm:w-auto"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger w-full sm:w-auto"
            onClick={() => void handleConfirm()}
            disabled={pending}
            aria-label="Confirm delete memory"
          >
            {pending ? "Deleting…" : "Delete memory"}
          </button>
        </div>
      </div>
    </div>
  );
}
