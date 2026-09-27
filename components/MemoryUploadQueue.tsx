"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUp, CircleAlert, RotateCw, X } from "lucide-react";
import { fetchApi } from "@/lib/api-client";
import { signAndUploadMomentFile, type SignedMomentUpload } from "@/lib/upload-client";
import { IMAGE_MIME_TYPES } from "@/lib/media";

type JobStatus = "queued" | "uploading" | "completed" | "failed";
type QueueItemInput = { id: string; file: File; contentHash: string };
export type QueueGroupInput = {
  occurredAt: Date;
  caption?: string;
  items: QueueItemInput[];
};

type Job = {
  id: string;
  childId: string;
  familyId: string;
  occurredAt: string;
  caption?: string;
  items: (QueueItemInput & {
    kind: "moment_image" | "moment_video";
    uploaded?: SignedMomentUpload;
    orphanKeys: string[];
    progress: number;
  })[];
  status: JobStatus;
  error?: string;
};

type QueueContextValue = {
  jobs: Job[];
  recoveredCount: number | null;
  enqueue: (params: { familyId: string; childId: string; groups: QueueGroupInput[] }) => void;
  retry: (id: string) => void;
  dismissRecovery: () => void;
};

const QueueContext = createContext<QueueContextValue | null>(null);
const MAX_ACTIVE_GROUPS = 2;
const MAX_RETRIES = 2;
const RECOVERY_KEY = "closer-memory-import-recovery";

async function cleanUnusedObjects(familyId: string, objectKeys: string[]) {
  const unique = [...new Set(objectKeys)];
  if (!unique.length) return;
  await fetchApi("/api/uploads/cleanup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familyId, objectKeys: unique }),
  }, "Could not clean up an unused upload");
}

function mediaKind(file: File): "moment_image" | "moment_video" {
  return IMAGE_MIME_TYPES.includes(file.type as (typeof IMAGE_MIME_TYPES)[number])
    ? "moment_image"
    : "moment_video";
}

function waitForConnection(): Promise<void> {
  if (navigator.onLine) return Promise.resolve();
  return new Promise((resolve) => window.addEventListener("online", () => resolve(), { once: true }));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function MemoryUploadQueueProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [recoveredCount, setRecoveredCount] = useState<number | null>(null);
  const jobsRef = useRef<Job[]>([]);
  const activeWorkers = useRef(0);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(RECOVERY_KEY);
      const parsed = saved ? JSON.parse(saved) as { pendingCount?: unknown } : null;
      setRecoveredCount(typeof parsed?.pendingCount === "number" ? parsed.pendingCount : 0);
    } catch {
      setRecoveredCount(0);
    }
  }, []);

  useEffect(() => {
    if (recoveredCount === null) return;
    const pendingCount = jobs.filter((job) => job.status !== "completed").length;
    if (pendingCount > 0) {
      window.localStorage.setItem(RECOVERY_KEY, JSON.stringify({ pendingCount, savedAt: Date.now() }));
    } else if (jobs.length > 0 || recoveredCount === 0) {
      window.localStorage.removeItem(RECOVERY_KEY);
    }
  }, [jobs, recoveredCount]);

  function replaceJobs(next: Job[]) {
    jobsRef.current = next;
    setJobs(next);
  }

  function updateJob(id: string, update: (job: Job) => Job) {
    replaceJobs(jobsRef.current.map((job) => job.id === id ? update(job) : job));
  }

  async function runJob(id: string) {
    let job = jobsRef.current.find((item) => item.id === id);
    if (!job || (job.status !== "queued" && job.status !== "failed")) return;
    let finalizing = false;
    updateJob(id, (current) => ({ ...current, status: "uploading", error: undefined }));

    try {
      for (const item of job.items) {
        if (item.uploaded) continue;
        let uploaded: SignedMomentUpload | undefined;
        let lastError: unknown;
        for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
          await waitForConnection();
          const staleKeys = jobsRef.current.find((entry) => entry.id === id)?.items
            .find((entry) => entry.id === item.id)?.orphanKeys ?? [];
          if (staleKeys.length) {
            await cleanUnusedObjects(job.familyId, staleKeys);
            updateJob(id, (current) => ({
              ...current,
              items: current.items.map((entry) => entry.id === item.id
                ? { ...entry, orphanKeys: entry.orphanKeys.filter((key) => !staleKeys.includes(key)) }
                : entry),
            }));
          }
          try {
            uploaded = await signAndUploadMomentFile({
              importId: job.id,
              familyId: job.familyId,
              childId: job.childId,
              file: item.file,
              contentHash: item.contentHash,
              kind: item.kind,
              onSigned: (signed) => updateJob(id, (current) => ({
                ...current,
                items: current.items.map((entry) => entry.id === item.id
                  ? { ...entry, orphanKeys: [...entry.orphanKeys, signed.objectKey] }
                  : entry),
              })),
              onProgress: (progress) => updateJob(id, (current) => ({
                ...current,
                items: current.items.map((entry) => entry.id === item.id ? { ...entry, progress } : entry),
              })),
            });
            break;
          } catch (error) {
            lastError = error;
            if (attempt < MAX_RETRIES) await delay(500 * 2 ** attempt);
          }
        }
        if (!uploaded) throw lastError ?? new Error("Couldn't upload this memory.");
        updateJob(id, (current) => ({
          ...current,
          items: current.items.map((entry) => entry.id === item.id
            ? { ...entry, uploaded, orphanKeys: entry.orphanKeys.filter((key) => key !== uploaded!.objectKey), progress: 100 }
            : entry),
        }));
        job = jobsRef.current.find((entry) => entry.id === id)!;
      }

      job = jobsRef.current.find((entry) => entry.id === id)!;
      const readyItems = job.items.map(({ uploaded: result, kind, file, contentHash }) => {
        if (!result) throw new Error("Couldn't prepare this memory.");
        if (!result.authorization) throw new Error("Couldn't verify this memory upload.");
        return {
          objectKey: result.objectKey,
          kind,
          mimeType: file.type,
          size: file.size,
          contentHash,
          hashAlgorithm: "sha256" as const,
          authorization: result.authorization,
        };
      });
      finalizing = true;
      await fetchApi<{ momentId: string }>("/api/moments/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          importId: job.id,
          familyId: job.familyId,
          childId: job.childId,
          occurredAt: job.occurredAt,
          caption: job.caption,
          items: readyItems,
        }),
      }, "Couldn't save this memory");
      updateJob(id, (current) => ({ ...current, status: "completed" }));
      window.dispatchEvent(new Event("closer:memory-added"));
    } catch (error) {
      const jobAtFailure = jobsRef.current.find((entry) => entry.id === id);
      if (jobAtFailure) {
        const keys = jobAtFailure.items.flatMap((item) => [
          ...item.orphanKeys,
          ...(finalizing && item.uploaded ? [item.uploaded.objectKey] : []),
        ]);
        await cleanUnusedObjects(jobAtFailure.familyId, keys).catch(() => {});
      }
      updateJob(id, (current) => ({
        ...current,
        status: "failed",
        error: error instanceof Error ? error.message : "Couldn't upload this memory.",
        items: finalizing
          ? current.items.map((item) => ({ ...item, uploaded: undefined, orphanKeys: [], progress: 0 }))
          : current.items,
      }));
    }
  }

  const runJobRef = useRef(runJob);
  useEffect(() => {
    runJobRef.current = runJob;
  });

  useEffect(() => {
    const pump = () => {
      while (activeWorkers.current < MAX_ACTIVE_GROUPS) {
        const next = jobsRef.current.find((job) => job.status === "queued");
        if (!next) break;
        activeWorkers.current += 1;
        void runJobRef.current(next.id).finally(() => {
          activeWorkers.current -= 1;
          pump();
        });
      }
    };
    pump();
  }, [jobs]);

  function enqueue({ familyId, childId, groups }: {
    familyId: string;
    childId: string;
    groups: QueueGroupInput[];
  }) {
    const created: Job[] = groups.map((group) => ({
      id: globalThis.crypto.randomUUID(),
      familyId,
      childId,
      occurredAt: group.occurredAt.toISOString(),
      caption: group.caption,
      items: group.items.map((item) => ({ ...item, kind: mediaKind(item.file), orphanKeys: [], progress: 0 })),
      status: "queued",
    }));
    replaceJobs([...jobsRef.current, ...created]);
  }

  function retry(id: string) {
    updateJob(id, (job) => ({ ...job, status: "queued", error: undefined }));
  }

  function dismissRecovery() {
    window.localStorage.removeItem(RECOVERY_KEY);
    setRecoveredCount(0);
  }

  return (
    <QueueContext.Provider value={{ jobs, recoveredCount, enqueue, retry, dismissRecovery }}>
      {children}
      <MemoryUploadIndicator />
      <MemoryUploadQueueSurface />
    </QueueContext.Provider>
  );
}

export function useMemoryUploadQueue() {
  const value = useContext(QueueContext);
  if (!value) throw new Error("Memory upload queue is not available");
  return value;
}

function MemoryUploadIndicator() {
  const { jobs } = useMemoryUploadQueue();
  const active = jobs.filter((job) => job.status === "queued" || job.status === "uploading");
  const failed = jobs.filter((job) => job.status === "failed");
  const completed = jobs.filter((job) => job.status === "completed").length;
  if (active.length === 0 && failed.length === 0) return null;

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("closer:open-upload-queue"))}
      aria-label="View memory upload progress"
      className="fixed bottom-24 right-4 z-30 flex min-h-12 items-center gap-3 rounded-xl border border-cream-300 bg-white px-4 text-left text-sm font-bold text-ink-900 shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-700"
    >
      {failed.length > 0 ? <CircleAlert className="h-4 w-4 text-clay-700" /> : <ArrowUp className="h-4 w-4 text-forest-700" />}
      <span>{failed.length > 0 ? "Memories need attention" : "Adding memories"}</span>
      <span className="text-ink-500">{completed} added · {active.length + failed.length} memories left</span>
    </button>
  );
}

function MemoryUploadQueueSurface() {
  const { jobs, retry, recoveredCount, dismissRecovery } = useMemoryUploadQueue();
  const [open, setOpen] = useState(false);
  const [offline, setOffline] = useState(false);
  const active = jobs.filter((job) => job.status === "queued" || job.status === "uploading");
  const uploading = jobs.filter((job) => job.status === "uploading").length;
  const waiting = jobs.filter((job) => job.status === "queued").length;
  const failed = jobs.filter((job) => job.status === "failed");

  useEffect(() => {
    const updateNetwork = () => setOffline(!navigator.onLine);
    updateNetwork();
    window.addEventListener("online", updateNetwork);
    window.addEventListener("offline", updateNetwork);
    const openQueue = () => setOpen(true);
    window.addEventListener("closer:open-upload-queue", openQueue);
    return () => {
      window.removeEventListener("online", updateNetwork);
      window.removeEventListener("offline", updateNetwork);
      window.removeEventListener("closer:open-upload-queue", openQueue);
    };
  }, []);

  useEffect(() => {
    if (recoveredCount && recoveredCount > 0) setOpen(true);
  }, [recoveredCount]);

  if (!open) return null;
  return (
    <div className="fixed inset-x-3 bottom-24 z-40 mx-auto max-w-lg rounded-xl border border-cream-300 bg-white p-4 shadow-xl" role="region" aria-label="Memory upload progress">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-extrabold text-ink-900">Adding memories</h2>
        <button type="button" onClick={() => setOpen(false)} className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-600 hover:bg-cream-100" aria-label="Close upload progress"><X className="h-5 w-5" /></button>
      </div>
      <p className="mt-1 text-sm text-ink-600" role="status">
        {offline
          ? "Upload paused · Waiting for connection"
          : `${jobs.filter((job) => job.status === "completed").length} memories added · ${uploading} uploading · ${waiting} waiting · ${failed.length} need attention`}
      </p>
      {recoveredCount !== null && recoveredCount > 0 && (
        <div className="mt-3 border-l-4 border-clay-500 bg-clay-50 px-3 py-3 text-sm text-ink-800" role="alert">
          <p className="font-bold">{recoveredCount} memories were interrupted.</p>
          <p className="mt-1">Your selected files aren&apos;t stored after closing Closer. Choose them again to continue.</p>
          <div className="mt-2 flex items-center gap-3">
            <Link href="/moments/import" onClick={dismissRecovery} className="inline-flex min-h-11 items-center font-bold text-forest-800">Choose files again</Link>
            <button type="button" onClick={dismissRecovery} className="min-h-11 px-2 text-sm font-bold text-ink-600">Dismiss</button>
          </div>
        </div>
      )}
      <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto">
        {jobs.filter((job) => job.status !== "completed").map((job) => {
          const item = job.items.find((entry) => entry.progress > 0 && entry.progress < 100);
          const percent = item?.progress ?? (job.status === "uploading" ? 100 : 0);
          return (
            <li key={job.id} className="flex items-center gap-3 border-t border-cream-200 py-3">
              {job.status === "failed" ? <CircleAlert className="h-5 w-5 shrink-0 text-clay-600" /> : <ArrowUp className="h-5 w-5 shrink-0 text-forest-700" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink-900">{job.items.length} {job.items.length === 1 ? "item" : "items"}</p>
                {job.status === "failed" ? <p className="text-xs text-clay-700">{job.error ?? "Couldn't upload this memory."}</p> : <progress className="mt-1 h-1.5 w-full accent-forest-700" max={100} value={percent} aria-label={`${percent}% uploaded`} />}
              </div>
              {job.status === "failed" && <button type="button" onClick={() => retry(job.id)} className="flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-bold text-forest-800 hover:bg-forest-50"><RotateCw className="h-4 w-4" />Try again</button>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-ink-500">Uploads pause if you close Closer. Keep it open until they finish.</p>
    </div>
  );
}
