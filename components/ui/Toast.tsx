"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { CheckCircle, AlertCircle, X } from "lucide-react";

export type ToastType = "success" | "error";

interface ToastProps {
  message: string;
  type?: ToastType;
  duration?: number;
  onClose: () => void;
}

export function Toast({ message, type = "success", duration = 3000, onClose }: ToastProps) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false);
      setTimeout(onClose, 300); // Wait for fade out animation
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, onClose]);

  return (
    <div
      className={cn(
        "fixed bottom-24 left-1/2 z-[100] w-full max-w-sm -translate-x-1/2 px-4 transition-all duration-300",
        visible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
      )}
    >
      <div
        className={cn(
          "flex items-center gap-3 rounded-2xl p-4 shadow-premium ring-1",
          type === "success" 
            ? "bg-forest-50 text-forest-800 ring-forest-700/10" 
            : "bg-clay-50 text-clay-600 ring-clay-600/20"
        )}
      >
        {type === "success" ? (
          <CheckCircle className="h-5 w-5 flex-none" />
        ) : (
          <AlertCircle className="h-5 w-5 flex-none" />
        )}
        <p className="flex-1 text-sm font-bold">{message}</p>
        <button
          onClick={() => setVisible(false)}
          aria-label="Dismiss notification"
          className="grid min-h-11 min-w-11 place-items-center rounded-lg hover:bg-black/5"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState<{ message: string; type: ToastType } | null>(null);

  const showToast = (message: string, type: ToastType = "success") => {
    setToast({ message, type });
  };

  const hideToast = () => {
    setToast(null);
  };

  return { toast, showToast, hideToast };
}
