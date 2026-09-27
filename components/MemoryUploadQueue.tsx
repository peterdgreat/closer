"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUp, CircleAlert, RotateCw, X } from "lucide-react";
import { fetchApi } from "@/lib/api-client";
import { signAndUploadMomentFile, type SignedMomentUpload } from "@/lib/upload-client";
import { IMAGE_MIME_TYPES } from "@/lib/media";
import { hashFileSha256 } from "@/lib/content-hash";
import {
  deletePersistedUploadFile,
  deletePersistedUploadJob,
  listPersistedUploads,
  persistUploadJob,
  storeRecoveredUploadFile,
  updatePersistedUploadJob,
  type PersistedUploadJob,
} from "@/lib/upload-persistence";

type JobStatus = "preparing" | "queued" | "uploading" | "completed" | "failed" | "needs_file";
type QueueItemInput = { id: string; file: File | null; contentHash: string; recoverable?: boolean };
type QueueGroupItemInput = { id: string; file: File; contentHash: string };
export type QueueGroupInput = {
  occurredAt: Date;
  caption?: string;
  items: QueueGroupItemInput[];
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
    recoverable: boolean;
  })[];
  status: JobStatus;
  error?: string;
};

type QueueContextValue = {
  jobs: Job[];
  recoveredCount: number;
  ready: boolean;
  enqueue: (params: { familyId: string; childId: string; groups: QueueGroupInput[] }) => Promise<void>;
  retry: (id: string) => void;
  dismissRecovery: () => void;
  restoreFiles: (id: string, files: File[]) => Promise<void>;
  cancel: (id: string) => Promise<void>;
};

const QueueContext = createContext<QueueContextValue | null>(null);
const MAX_ACTIVE_GROUPS = 2;
const MAX_RETRIES = 2;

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

function toPersistedJob(job: Job, userId: string): PersistedUploadJob {
  return {
    id: job.id,
    userId,
    familyId: job.familyId,
    childId: job.childId,
    occurredAt: job.occurredAt,
    caption: job.caption,
    status: job.status === "completed" ? "completed" : job.status === "failed" ? "failed" : job.status === "needs_file" ? "needs_file" : job.status === "uploading" ? "uploading" : "queued",
    error: job.error,
    updatedAt: Date.now(),
    items: job.items.map((item) => ({
      id: item.id,
      name: item.file?.name ?? item.id,
      type: item.file?.type ?? item.uploaded?.mimeType ?? "application/octet-stream",
      size: item.file?.size ?? item.uploaded?.size ?? 0,
      lastModified: item.file?.lastModified ?? 0,
      contentHash: item.contentHash,
      kind: item.kind,
      occurredAt: job.occurredAt,
      uploaded: item.uploaded ? {
        objectKey: item.uploaded.objectKey,
        mimeType: item.uploaded.mimeType,
        size: item.uploaded.size,
        kind: item.kind,
        contentHash: item.contentHash,
        hashAlgorithm: "sha256",
        previewDataUrl: item.uploaded.previewDataUrl,
      } : undefined,
      orphanKeys: item.orphanKeys,
    })),
  };
}

export function MemoryUploadQueueProvider({ children, userId, familyId }: {
  children: ReactNode;
  userId: string | null;
  familyId: string | null;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [recoveredCount, setRecoveredCount] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const jobsRef = useRef<Job[]>([]);
  const activeWorkers = useRef(0);
  const savedJobSignatures = useRef(new Map<string, string>());

  useEffect(() => {
    let alive = true;
    if (!userId || !familyId) {
      setJobs([]);
      jobsRef.current = [];
      setRecoveredCount(0);
      setHydrated(true);
      return () => { alive = false; };
    }

    setHydrated(false);
    void listPersistedUploads(userId, familyId).then((restored) => {
      if (!alive) return;
      const restoredJobs: Job[] = restored.map(({ job, files }) => ({
        ...job,
        items: job.items.map((item) => ({
          id: item.id,
          file: files.get(item.id) ?? null,
          contentHash: item.contentHash,
          kind: item.kind,
          uploaded: item.uploaded,
          orphanKeys: item.orphanKeys ?? [],
          progress: item.uploaded ? 100 : 0,
          recoverable: files.has(item.id) || Boolean(item.uploaded),
        })),
      }));
      jobsRef.current = restoredJobs;
      setJobs(restoredJobs);
      setRecoveredCount(restoredJobs.filter((job) => job.status !== "completed").length);
    }).catch(() => {
      if (alive) setRecoveredCount(0);
    }).finally(() => {
      if (alive) setHydrated(true);
    });
    return () => { alive = false; };
  }, [userId, familyId]);

  useEffect(() => {
    if (!userId) return;
    for (const job of jobs) {
      if (job.status === "preparing" || job.status === "completed") continue;
      const snapshot = toPersistedJob(job, userId);
      const signature = JSON.stringify({ ...snapshot, updatedAt: 0 });
      if (savedJobSignatures.current.get(job.id) === signature) continue;
      savedJobSignatures.current.set(job.id, signature);
      void updatePersistedUploadJob(snapshot);
    }
  }, [jobs, userId]);

  function replaceJobs(next: Job[]) {
    jobsRef.current = next;
    setJobs(next);
  }

  function updateJob(id: string, update: (job: Job) => Job) {
    replaceJobs(jobsRef.current.map((job) => job.id === id ? update(job) : job));
  }

  async function persistJob(id: string) {
    const job = jobsRef.current.find((entry) => entry.id === id);
    if (job && userId) await updatePersistedUploadJob(toPersistedJob(job, userId));
  }

  async function runJob(id: string) {
    let job = jobsRef.current.find((item) => item.id === id);
    if (!job || (job.status !== "queued" && job.status !== "failed")) return;
    let finalizing = false;
    updateJob(id, (current) => ({ ...current, status: "uploading", error: undefined }));
    await persistJob(id);

    try {
      job = jobsRef.current.find((entry) => entry.id === id)!;
      const needsRecoveryAuthorization = job.items.filter((item) => item.uploaded && !item.uploaded.authorization);
      if (needsRecoveryAuthorization.length > 0) {
        const recovered = await fetchApi<{ recovered: { objectKey: string; authorization: string }[] }>("/api/moments/import/recover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            importId: job.id,
            familyId: job.familyId,
            childId: job.childId,
            items: needsRecoveryAuthorization.map((item) => ({
              objectKey: item.uploaded!.objectKey,
              kind: item.kind,
              mimeType: item.uploaded!.mimeType,
              size: item.uploaded!.size,
              contentHash: item.contentHash,
            })),
          }),
        }, "Couldn't verify interrupted uploads");
        const authorizationByKey = new Map(recovered.recovered.map((item) => [item.objectKey, item.authorization]));
        updateJob(id, (current) => ({
          ...current,
          items: current.items.map((item) => {
            if (!item.uploaded || item.uploaded.authorization) return item;
            const authorization = authorizationByKey.get(item.uploaded.objectKey);
            return authorization ? { ...item, uploaded: { ...item.uploaded, authorization } } : { ...item, uploaded: undefined, progress: 0 };
          }),
        }));
        job = jobsRef.current.find((entry) => entry.id === id)!;
        for (const item of job.items) {
          if (!item.uploaded && !item.file) throw new Error("This file could not be recovered from this device.");
        }
        await persistJob(id);
      }

      for (const item of job.items) {
        if (item.uploaded) continue;
        if (!item.file) throw new Error("This file needs to be selected again before it can resume.");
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
              onSigned: async (signed) => {
                updateJob(id, (current) => ({
                  ...current,
                  items: current.items.map((entry) => entry.id === item.id
                    ? { ...entry, orphanKeys: [...entry.orphanKeys, signed.objectKey] }
                    : entry),
                }));
                await persistJob(id);
              },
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
        await persistJob(id);
        job = jobsRef.current.find((entry) => entry.id === id)!;
      }

      const readyItems = job.items.map(({ uploaded: result, kind, contentHash }) => {
        if (!result) throw new Error("Couldn't prepare this memory.");
        if (!result.authorization) throw new Error("Couldn't verify this memory upload.");
        return {
          objectKey: result.objectKey,
          kind,
          mimeType: result.mimeType,
          size: result.size,
          contentHash,
          hashAlgorithm: "sha256" as const,
          authorization: result.authorization,
          placeholderDataUrl: result.previewDataUrl,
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
      await deletePersistedUploadJob(id);
      setRecoveredCount((count) => Math.max(0, count - 1));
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
        status: current.items.some((item) => !item.file && !item.uploaded) ? "needs_file" : "failed",
        error: error instanceof Error ? error.message : "Couldn't upload this memory.",
        items: finalizing
          ? current.items.map((item) => ({ ...item, uploaded: undefined, orphanKeys: [], progress: 0 }))
          : current.items,
      }));
      await persistJob(id);
    }
  }

  const runJobRef = useRef(runJob);
  useEffect(() => {
    runJobRef.current = runJob;
  });

  useEffect(() => {
    const pump = () => {
      if (!hydrated) return;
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
  }, [jobs, hydrated]);

  async function enqueue({ familyId, childId, groups }: {
    familyId: string;
    childId: string;
    groups: QueueGroupInput[];
  }) {
    if (!userId) throw new Error("Sign in again before adding memories.");
    const created: Job[] = groups.map((group) => ({
      id: globalThis.crypto.randomUUID(),
      familyId,
      childId,
      occurredAt: group.occurredAt.toISOString(),
      caption: group.caption,
      items: group.items.map((item) => ({ ...item, kind: mediaKind(item.file), orphanKeys: [], progress: 0, recoverable: false })),
      status: "preparing",
    }));
    replaceJobs([...jobsRef.current, ...created]);
    setRecoveredCount((count) => count + created.length);

    for (const job of created) {
      const persisted = await persistUploadJob({
        job: toPersistedJob(job, userId),
        files: new Map(job.items.flatMap((item) => item.file ? [[item.id, item.file] as const] : [])),
      });
      updateJob(job.id, (current) => ({
        ...current,
        status: "queued",
        items: current.items.map((item) => ({ ...item, recoverable: persisted.recoverableIds.has(item.id) })),
      }));
      await persistJob(job.id);
    }
  }

  function retry(id: string) {
    updateJob(id, (job) => ({
      ...job,
      status: job.items.some((item) => !item.file && !item.uploaded) ? "needs_file" : "queued",
      error: undefined,
    }));
  }

  async function restoreFiles(id: string, files: File[]) {
    const job = jobsRef.current.find((entry) => entry.id === id);
    if (!job) return;
    const missing = job.items.filter((item) => !item.file && !item.uploaded);
    const hashes = await Promise.all(files.map((file) => hashFileSha256(file)));
    const matches = new Map<string, File>();
    for (const item of missing) {
      const matchIndex = hashes.findIndex((hash, index) => hash === item.contentHash && ![...matches.values()].includes(files[index]));
      if (matchIndex >= 0) matches.set(item.id, files[matchIndex]);
    }
    if (!matches.size) throw new Error("Those files do not match the interrupted uploads.");

    for (const [itemId, file] of matches) await storeRecoveredUploadFile(id, itemId, file);
    updateJob(id, (current) => {
      const items = current.items.map((item) => matches.has(item.id)
        ? { ...item, file: matches.get(item.id)!, recoverable: true }
        : item);
      return {
        ...current,
        items,
        status: items.every((item) => item.file || item.uploaded) ? "queued" : "needs_file",
        error: undefined,
      };
    });
    const fullyRecovered = jobsRef.current.find((entry) => entry.id === id)?.items.every((item) => item.file || item.uploaded) ?? false;
    if (fullyRecovered) setRecoveredCount((count) => Math.max(0, count - 1));
    await persistJob(id);
  }

  async function cancel(id: string) {
    const job = jobsRef.current.find((entry) => entry.id === id);
    if (!job || job.status === "uploading") return;
    await cleanUnusedObjects(job.familyId, job.items.flatMap((item) => [
      ...item.orphanKeys,
      ...(item.uploaded ? [item.uploaded.objectKey] : []),
    ]));
    await deletePersistedUploadJob(id);
    replaceJobs(jobsRef.current.filter((entry) => entry.id !== id));
    setRecoveredCount((count) => Math.max(0, count - 1));
  }

  function dismissRecovery() {
    setRecoveredCount(0);
  }

  return (
    <QueueContext.Provider value={{ jobs, recoveredCount, ready: hydrated, enqueue, retry, dismissRecovery, restoreFiles, cancel }}>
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
  const preparing = jobs.filter((job) => job.status === "preparing").length;
  const attention = jobs.filter((job) => job.status === "failed" || job.status === "needs_file");
  const completed = jobs.filter((job) => job.status === "completed").length;
  if (active.length === 0 && attention.length === 0 && preparing === 0) return null;

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("closer:open-upload-queue"))}
      aria-label="View memory upload progress"
      className="fixed bottom-24 right-4 z-30 flex min-h-12 items-center gap-3 rounded-xl border border-cream-300 bg-white px-4 text-left text-sm font-bold text-ink-900 shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-700"
    >
      {attention.length > 0 ? <CircleAlert className="h-4 w-4 text-clay-700" /> : <ArrowUp className="h-4 w-4 text-forest-700" />}
      <span>{preparing > 0 ? "Saving upload recovery" : attention.length > 0 ? "Memories need attention" : "Adding memories"}</span>
      <span className="text-ink-500">{completed} added · {active.length + attention.length} memories left</span>
    </button>
  );
}

function MemoryUploadQueueSurface() {
  const { jobs, retry, recoveredCount, dismissRecovery, restoreFiles, cancel } = useMemoryUploadQueue();
  const [open, setOpen] = useState(false);
  const [offline, setOffline] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const active = jobs.filter((job) => job.status === "queued" || job.status === "uploading");
  const preparing = jobs.filter((job) => job.status === "preparing").length;
  const uploading = jobs.filter((job) => job.status === "uploading").length;
  const waiting = jobs.filter((job) => job.status === "queued").length;
  const failed = jobs.filter((job) => job.status === "failed");
  const needsFile = jobs.filter((job) => job.status === "needs_file");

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
          : preparing > 0
            ? `Saving ${preparing} ${preparing === 1 ? "memory" : "memories"} for recovery...`
            : jobs.length === 0
            ? recoveredCount > 0 ? `${recoveredCount} unfinished ${recoveredCount === 1 ? "memory" : "memories"}` : "No uploads to recover"
            : `${jobs.filter((job) => job.status === "completed").length} memories added · ${uploading} uploading · ${waiting} waiting · ${needsFile.length} need files · ${failed.length} failed`}
      </p>
      {recoveredCount > 0 && jobs.length === 0 && <p className="mt-3 text-sm text-ink-600" role="status">Unfinished upload details were found, but no recoverable job was available. Select the files again to start a new import.</p>}
      <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto">
        {jobs.filter((job) => job.status !== "completed").map((job) => {
          const item = job.items.find((entry) => entry.progress > 0 && entry.progress < 100);
          const percent = item?.progress ?? (job.status === "uploading" ? 100 : 0);
          return (
            <li key={job.id} className="flex items-center gap-3 border-t border-cream-200 py-3">
              {job.status === "failed" || job.status === "needs_file" ? <CircleAlert className="h-5 w-5 shrink-0 text-clay-600" /> : <ArrowUp className="h-5 w-5 shrink-0 text-forest-700" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink-900">{job.items.length} {job.items.length === 1 ? "item" : "items"}</p>
                {job.status === "needs_file"
                  ? <p className="text-xs text-clay-700">We couldn&apos;t recover {job.items.filter((entry) => !entry.file && !entry.uploaded).length} file{job.items.filter((entry) => !entry.file && !entry.uploaded).length === 1 ? "" : "s"} after Closer was interrupted.</p>
                  : job.status === "failed"
                    ? <p className="text-xs text-clay-700">{job.error ?? "Couldn't upload this memory."}</p>
                    : <progress className="mt-1 h-1.5 w-full accent-forest-700" max={100} value={percent} aria-label={`${percent}% uploaded`} />}
              </div>
              {job.status === "needs_file" && <label className="flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-bold text-forest-800 hover:bg-forest-50">Choose missing file<input type="file" multiple className="sr-only" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; setRecoveryError(null); void restoreFiles(job.id, files).catch((error: unknown) => setRecoveryError(error instanceof Error ? error.message : "Those files could not be matched.")); }} /></label>}
              {job.status === "failed" && <button type="button" onClick={() => retry(job.id)} className="flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-bold text-forest-800 hover:bg-forest-50"><RotateCw className="h-4 w-4" />Try again</button>}
              {job.status !== "uploading" && <button type="button" onClick={() => void cancel(job.id)} className="min-h-11 px-2 text-sm font-bold text-ink-600">Remove</button>}
            </li>
          );
        })}
      </ul>
      {recoveryError && <p className="mt-2 text-sm font-bold text-clay-700" role="alert">{recoveryError}</p>}
      {jobs.some((job) => job.items.some((item) => !item.recoverable && !item.uploaded)) && <p className="mt-2 text-xs text-ink-500">Some files couldn&apos;t be saved for restart recovery. Keep Closer open while those files upload.</p>}
      {active.length > 0 && <p className="mt-2 text-xs text-ink-500">You can keep using Closer. If the browser is interrupted, saved files resume when you return; background uploading is not guaranteed.</p>}
    </div>
  );
}
