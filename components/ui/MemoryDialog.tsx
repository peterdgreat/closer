"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

export function MemoryDialog({
  children,
  trigger,
  onDismiss,
}: {
  children: ReactNode;
  trigger: RefObject<HTMLButtonElement | null>;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = trigger.current;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [trigger]);

  return (
    <dialog
      ref={ref}
      aria-label="Family memory"
      className="memory-dialog fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-ink-900 p-0"
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
