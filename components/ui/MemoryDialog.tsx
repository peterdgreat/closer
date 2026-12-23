"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

export function MemoryDialog({
  label = "Family memory",
  className,
  children,
  trigger,
  onDismiss,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
  trigger: RefObject<HTMLButtonElement | null>;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = trigger.current;
    const overflow = document.body.style.overflow;
    // Some mobile browsers resize only the visual viewport when the keyboard opens.
    const viewport = window.visualViewport;
    function resize() {
      if (!viewport || viewport.scale !== 1) return;
      const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      dialog.style.setProperty("--keyboard-bottom", bottom + "px");
      dialog.style.setProperty("--comments-height", viewport.height * 0.48 + "px");
      dialog.style.setProperty("--viewer-top", viewport.offsetTop + "px");
    }
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
      dialog.close();
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [trigger]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={className ?? "memory-dialog fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-ink-900 p-0"}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
          onDismiss();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
