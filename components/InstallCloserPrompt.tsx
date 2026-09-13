"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Check, Download, Share, X } from "lucide-react";
import {
  canPromptInstall,
  initializeInstallPrompt,
  isIosSafari,
  isStandalone,
  promptInstall,
  registerServiceWorker,
  subscribeInstallAvailability,
} from "@/lib/platform/install";

const DISMISSED_KEY = "closer-pwa-install-dismissed-v2";
const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

type InstallCloserPromptProps = {
  childName?: string | null;
  mode?: "automatic" | "manual";
};

export function InstallCloserPrompt({ childName, mode = "automatic" }: InstallCloserPromptProps) {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [showIosInstructions, setShowIosInstructions] = useState(false);
  const [showBrowserInstructions, setShowBrowserInstructions] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    registerServiceWorker();
    const cleanup = initializeInstallPrompt();
    const refresh = () => setAvailable(canPromptInstall());
    const unsubscribe = subscribeInstallAvailability(refresh);
    setInstalled(isStandalone());
    refresh();
    const installedHandler = () => {
      setInstalled(true);
      setOpen(false);
      setConfirmed(true);
    };
    window.addEventListener("appinstalled", installedHandler);
    return () => {
      cleanup();
      unsubscribe();
      window.removeEventListener("appinstalled", installedHandler);
    };
  }, []);

  useEffect(() => {
    if (mode !== "automatic" || installed || open) return;
    const dismissedAt = Number(window.localStorage.getItem(DISMISSED_KEY) ?? 0);
    if (dismissedAt && Date.now() - dismissedAt < COOLDOWN_MS) return;
    const timer = window.setTimeout(() => {
      setOpen(true);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [available, installed, mode, open]);

  if (installed) return null;
  if (confirmed) {
    return <p className="mt-3 flex items-center gap-2 text-sm font-bold text-forest-700"><Check className="h-4 w-4" /> Closer added to your phone.</p>;
  }

  async function addCloser() {
    if (isIosSafari() && !available) {
      setShowIosInstructions(true);
      return;
    }
    let outcome: Awaited<ReturnType<typeof promptInstall>>;
    try {
      outcome = await promptInstall();
    } catch {
      setShowBrowserInstructions(true);
      return;
    }
    if (outcome === "accepted") {
      setInstalled(true);
      setOpen(false);
      setConfirmed(true);
    }
    if (outcome === "unavailable" && isIosSafari()) setShowIosInstructions(true);
    if (outcome === "unavailable" && !isIosSafari()) setShowBrowserInstructions(true);
  }

  function dismiss() {
    window.localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    setOpen(false);
  }

  const title = childName ? `Keep ${childName}'s Memory Lane close` : "Keep your family's memories close";
  const description = childName
    ? `Add Closer to your phone so ${childName}'s memories are always easy to reach.`
    : "Add Closer to your phone for quicker access to your family's Memory Lane.";

  if (mode === "manual") {
    return (
      <div className="rounded-2xl bg-cream-50 p-4 ring-1 ring-cream-200">
        <div className="flex items-center gap-3">
          <Image src="/icons/pwa-192.png" alt="Closer" width={40} height={40} className="h-10 w-10 rounded-xl" />
          <div className="min-w-0 flex-1"><h2 className="font-black text-ink-900">Add Closer to your phone</h2><p className="text-sm text-ink-700">{description}</p></div>
        </div>
        <button type="button" onClick={() => void addCloser()} className="btn-primary mt-4 w-full"><Download className="h-4 w-4" /> Add Closer</button>
        {showIosInstructions ? <InstallInstructions onClose={() => setShowIosInstructions(false)} /> : null}
        {showBrowserInstructions ? <BrowserInstallInstructions onClose={() => setShowBrowserInstructions(false)} /> : null}
      </div>
    );
  }

  if (!open) return null;
  return (
    <div className="fixed inset-x-4 bottom-24 z-[70] mx-auto max-w-md rounded-3xl bg-cream-50 p-5 shadow-2xl ring-1 ring-cream-200">
      <button type="button" onClick={dismiss} className="absolute right-3 top-3 rounded-lg p-2 text-ink-500 hover:bg-cream-100" aria-label="Not now"><X className="h-4 w-4" /></button>
      <div className="flex items-center gap-3 pr-6">
        <Image src="/icons/pwa-192.png" alt="Closer" width={48} height={48} className="h-12 w-12 rounded-2xl" />
        <div><h2 className="text-lg font-black text-ink-900">{title}</h2><p className="mt-1 text-sm leading-relaxed text-ink-700">{description}</p></div>
      </div>
      <div className="mt-4 flex gap-2"><button type="button" onClick={() => void addCloser()} className="btn-primary flex-1"><Download className="h-4 w-4" /> Add Closer</button><button type="button" onClick={dismiss} className="btn-secondary">Not now</button></div>
      {showIosInstructions ? <InstallInstructions onClose={() => setShowIosInstructions(false)} /> : null}
      {showBrowserInstructions ? <BrowserInstallInstructions onClose={() => setShowBrowserInstructions(false)} /> : null}
    </div>
  );
}

function InstallInstructions({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end bg-ink-900/25 p-4 md:items-center md:justify-center" role="dialog" aria-modal="true" aria-labelledby="install-instructions-title">
      <div className="w-full max-w-md rounded-3xl bg-cream-50 p-5 shadow-2xl ring-1 ring-cream-200">
        <div className="flex items-center justify-between"><h2 id="install-instructions-title" className="text-lg font-black text-ink-900">Add Closer to your Home Screen</h2><button type="button" onClick={onClose} className="rounded-lg p-2" aria-label="Close"><X className="h-5 w-5" /></button></div>
        <ol className="mt-5 space-y-4 text-sm font-bold text-ink-700"><li className="flex gap-3"><Share className="h-5 w-5 shrink-0 text-forest-700" />Tap the Share button in Safari.</li><li className="flex gap-3"><Download className="h-5 w-5 shrink-0 text-forest-700" />Choose <strong>Add to Home Screen</strong>.</li><li className="flex gap-3"><Check className="h-5 w-5 shrink-0 text-forest-700" />Tap <strong>Add</strong>.</li></ol>
        <button type="button" onClick={onClose} className="btn-secondary mt-6 w-full">Done</button>
      </div>
    </div>
  );
}

function BrowserInstallInstructions({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end bg-ink-900/25 p-4 md:items-center md:justify-center" role="dialog" aria-modal="true" aria-labelledby="browser-install-instructions-title">
      <div className="w-full max-w-md rounded-3xl bg-cream-50 p-5 shadow-2xl ring-1 ring-cream-200">
        <div className="flex items-center justify-between"><h2 id="browser-install-instructions-title" className="text-lg font-black text-ink-900">Add Closer to your device</h2><button type="button" onClick={onClose} className="rounded-lg p-2" aria-label="Close"><X className="h-5 w-5" /></button></div>
        <p className="mt-5 text-sm font-bold leading-relaxed text-ink-700">Open your browser menu and choose <strong>Install Closer</strong> or <strong>Add to Home Screen</strong>.</p>
        <button type="button" onClick={onClose} className="btn-secondary mt-6 w-full">Done</button>
      </div>
    </div>
  );
}
