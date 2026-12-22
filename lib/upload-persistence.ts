export type PersistedUploadItem = {
  id: string;
  name: string;
  type: string;
  size: number;
  lastModified: number;
  contentHash: string;
  kind: "moment_image" | "moment_video";
  occurredAt: string;
  uploaded?: {
    objectKey: string;
    mimeType: string;
    size: number;
    kind: "moment_image" | "moment_video";
    contentHash?: string;
    hashAlgorithm?: "sha256";
    previewDataUrl?: string;
  };
  orphanKeys: string[];
};

export type PersistedUploadJob = {
  id: string;
  userId: string;
  familyId: string;
  childId: string;
  occurredAt: string;
  caption?: string;
  items: PersistedUploadItem[];
  status: "queued" | "uploading" | "completed" | "failed" | "needs_file";
  error?: string;
  updatedAt: number;
};

export type RestoredUpload = {
  job: PersistedUploadJob;
  files: Map<string, File>;
};

const DATABASE_NAME = "closer-upload-recovery";
const DATABASE_VERSION = 1;
const JOBS_STORE = "jobs";
const FILES_STORE = "files";
const PERSISTENCE_REQUESTED_KEY = "closer-upload-persistence-requested";
const FALLBACK_INDEX_KEY = "closer-upload-recovery-index";
const RECOVERY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

let signingOut = false;

export async function purgeUploadRecovery(): Promise<void> {
  signingOut = true;
  // Free quota before notifying other tabs. A failed notification must never
  // prevent the independent IndexedDB cleanup.
  let localFailure = false;
  try {
    if (typeof localStorage !== "undefined") {
      for (let index = localStorage.length - 1; index >= 0; index--) {
        const key = localStorage.key(index);
        if (key?.startsWith("closer-upload-")) localStorage.removeItem(key);
      }
      localStorage.setItem("closer-session-ended", crypto.randomUUID());
    }
  } catch {
    localFailure = true;
  }
  if (typeof indexedDB !== "undefined") {
    const db = await openDatabase();
    try {
      const tx = db.transaction([JOBS_STORE, FILES_STORE], "readwrite");
      tx.objectStore(JOBS_STORE).clear();
      tx.objectStore(FILES_STORE).clear();
      await transactionDone(tx);
    } finally {
      db.close();
    }
  }
  if (localFailure) throw new Error("Could not clear local recovery or notify other tabs");
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (event.key === "closer-session-ended") {
      signingOut = true;
      window.location.replace("/login");
    }
  });
}

function fallbackJobKey(id: string): string {
  return `closer-upload-job:${id}`;
}

function saveFallbackJob(job: PersistedUploadJob) {
  if (signingOut || typeof localStorage === "undefined") return;
  localStorage.setItem(fallbackJobKey(job.id), JSON.stringify(job));
  const ids = new Set<string>(JSON.parse(localStorage.getItem(FALLBACK_INDEX_KEY) ?? "[]") as string[]);
  ids.add(job.id);
  localStorage.setItem(FALLBACK_INDEX_KEY, JSON.stringify([...ids]));
}

function deleteFallbackJob(id: string) {
  if (signingOut || typeof localStorage === "undefined") return;
  localStorage.removeItem(fallbackJobKey(id));
  const ids = (JSON.parse(localStorage.getItem(FALLBACK_INDEX_KEY) ?? "[]") as string[]).filter((savedId) => savedId !== id);
  localStorage.setItem(FALLBACK_INDEX_KEY, JSON.stringify(ids));
}

function openDatabase(): Promise<IDBDatabase> {
  if (!("indexedDB" in globalThis)) return Promise.reject(new Error("Local upload recovery is unavailable"));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(JOBS_STORE)) database.createObjectStore(JOBS_STORE, { keyPath: "id" });
      if (!database.objectStoreNames.contains(FILES_STORE)) database.createObjectStore(FILES_STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Local upload recovery is unavailable"));
    request.onblocked = () => reject(new Error("Close another Closer tab to enable upload recovery"));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not save upload recovery data"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save upload recovery data"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Could not save upload recovery data"));
  });
}

async function requestPersistentStorage(): Promise<void> {
  if (typeof window === "undefined" || !navigator.storage?.persist) return;
  try {
    if (localStorage.getItem(PERSISTENCE_REQUESTED_KEY)) return;
    localStorage.setItem(PERSISTENCE_REQUESTED_KEY, "1");
    await navigator.storage.persist();
  } catch {
    // Quota estimates are still used if the browser declines persistence.
  }
}

export async function persistUploadJob(params: {
  job: PersistedUploadJob;
  files: Map<string, File>;
}): Promise<{ recoverableIds: Set<string>; persistenceAvailable: boolean }> {
  const recoverableIds = new Set<string>();
  let persistenceAvailable = true;
  try {
    await requestPersistentStorage();
    const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
    const available = estimate?.quota != null && estimate.usage != null
      ? Math.max(0, estimate.quota - estimate.usage)
      : Number.POSITIVE_INFINITY;
    let remaining = available;
    const database = await openDatabase();
    try {
      // Commit ownership and expiry before any bytes. After interruption the
      // reader derives readiness from the files that actually committed.
      if (signingOut) throw new Error("Session ended");
      const metadata = database.transaction(JOBS_STORE, "readwrite");
      metadata.objectStore(JOBS_STORE).put({
        ...params.job, status: "needs_file", updatedAt: Date.now(),
      } satisfies PersistedUploadJob);
      await transactionDone(metadata);
      for (const item of params.job.items) {
        const file = params.files.get(item.id);
        if (!file || file.size > remaining) continue;
        try {
          if (signingOut) break;
          const saved = await saveOwnedFile(database, params.job.id, item.id, file);
          if (!saved) break;
          recoverableIds.add(item.id);
          remaining -= file.size;
        } catch {
          persistenceAvailable = false;
          break;
        }
      }
    } finally {
      database.close();
    }
  } catch {
    persistenceAvailable = false;
    const storedJob = {
      ...params.job,
      status: "needs_file" as const,
      updatedAt: Date.now(),
    };
    try {
      saveFallbackJob(storedJob);
    } catch {
      // Surface as non-recoverable in the current tab; no bytes or secrets are persisted here.
    }
  }
  return { recoverableIds, persistenceAvailable };
}

export async function updatePersistedUploadJob(job: PersistedUploadJob): Promise<void> {
  const snapshot = { ...job, updatedAt: Date.now() };
  try {
    saveFallbackJob(snapshot);
  } catch {
    // IndexedDB remains the preferred metadata store.
  }
  try {
    const database = await openDatabase();
    try {
      if (signingOut) throw new Error("Session ended");
      const transaction = database.transaction(JOBS_STORE, "readwrite");
      transaction.objectStore(JOBS_STORE).put(snapshot);
      await transactionDone(transaction);
    } finally {
      database.close();
    }
  } catch {
    // In-memory queue remains usable if persistence becomes unavailable mid-upload.
  }
}

async function saveOwnedFile(database: IDBDatabase, jobId: string, itemId: string, file: File): Promise<boolean> {
  // A cancellation in another tab must not leave a late write behind.
  const tx = database.transaction([JOBS_STORE, FILES_STORE], "readwrite");
  const stored = await requestResult(tx.objectStore(JOBS_STORE).get(jobId)) as PersistedUploadJob | undefined;
  if (signingOut) return false;
  // A job created while IndexedDB was unavailable may exist only in fallback
  // storage. Restore its metadata atomically with the reselected file.
  const job: PersistedUploadJob | null = stored ?? JSON.parse(localStorage.getItem(fallbackJobKey(jobId)) ?? "null");
  if (!job || job.id !== jobId || job.status === "completed" || !Number.isFinite(job.updatedAt)
    || Date.now() - job.updatedAt > RECOVERY_RETENTION_MS || !job.items.some(item => item.id === itemId)) return false;
  if (!stored) tx.objectStore(JOBS_STORE).put(job);
  tx.objectStore(FILES_STORE).put({ key: `${jobId}:${itemId}`, jobId, itemId, blob: file });
  await transactionDone(tx);
  return true;
}

export async function storeRecoveredUploadFile(jobId: string, itemId: string, file: File): Promise<void> {
  const database = await openDatabase();
  try {
    if (!await saveOwnedFile(database, jobId, itemId, file)) {
      throw new Error("Upload recovery is no longer available. Reload and try again.");
    }
  } finally {
    database.close();
  }
}

export async function listPersistedUploads(userId: string, familyId: string): Promise<RestoredUpload[]> {
  if (signingOut) return [];
  let database: IDBDatabase | null = null;
  try {
    database = await openDatabase();
  } catch {
    database = null;
  }
  const fallbackJobs: PersistedUploadJob[] = [];
  try {
    const ids = JSON.parse(localStorage.getItem(FALLBACK_INDEX_KEY) ?? "[]") as string[];
    for (const id of ids) {
      const value = localStorage.getItem(fallbackJobKey(id));
      if (!value) continue;
      const job = JSON.parse(value) as PersistedUploadJob;
      if (!Number.isFinite(job.updatedAt) || Date.now() - job.updatedAt > RECOVERY_RETENTION_MS || job.status === "completed") {
        deleteFallbackJob(id);
      } else fallbackJobs.push(job);
    }
  } catch {
    // Ignore corrupt fallback metadata and rely on IndexedDB, if available.
  }
  if (!database) {
    return fallbackJobs
      .filter((job) => job.userId === userId && job.familyId === familyId && job.status !== "completed")
      .map((job) => ({ job: { ...job, status: "needs_file" }, files: new Map() }));
  }
  try {
    // Expire jobs in the same transaction as their bytes, including jobs
    // belonging to accounts that may never use this device again.
    const tx = database.transaction([JOBS_STORE, FILES_STORE], "readwrite");
    const jobs = tx.objectStore(JOBS_STORE);
    const files = tx.objectStore(FILES_STORE);
    const stored = await requestResult(jobs.getAll()) as PersistedUploadJob[];
    const jobsById = new Map(stored.map(job => [job.id, job]));
    for (const job of fallbackJobs) {
      if (!jobsById.has(job.id)) jobsById.set(job.id, job);
    }
    const expired = new Set<string>();
    const reads: Promise<RestoredUpload>[] = [];
    for (const job of jobsById.values()) {
      if (!Number.isFinite(job.updatedAt) || Date.now() - job.updatedAt > RECOVERY_RETENTION_MS || job.status === "completed") {
        jobs.delete(job.id);
        expired.add(job.id);
        continue;
      }
      if (job.userId !== userId || job.familyId !== familyId) continue;
      const recovered = new Map<string, File>();
      const items = job.items.map(async item => {
        const entry = await requestResult(files.get(`${job.id}:${item.id}`));
        if (entry?.jobId === job.id && entry.itemId === item.id) {
          recovered.set(item.id, new File([entry.blob], item.name, { type: item.type, lastModified: item.lastModified }));
        }
      });
      reads.push(Promise.all(items).then((): RestoredUpload => {
        const missing = job.items.some(item => !item.uploaded && !recovered.has(item.id));
        return { job: { ...job, status: missing ? "needs_file" : "queued" }, files: recovered };
      }));
    }
    const cleanup = expired.size ? requestResult(files.getAllKeys()).then(keys => {
      for (const key of keys) {
        if (typeof key === "string" && expired.has(key.split(":", 1)[0])) files.delete(key);
      }
    }) : undefined;
    const [result] = await Promise.all([Promise.all(reads), transactionDone(tx), cleanup]);
    for (const id of expired) {
      try { deleteFallbackJob(id); } catch { /* Local storage may be unavailable. */ }
    }
    return signingOut ? [] : result;
  } finally {
    database.close();
  }
}

export async function deletePersistedUploadJob(jobId: string): Promise<void> {
  try { deleteFallbackJob(jobId); } catch { /* Still remove IndexedDB records. */ }
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch {
    return;
  }
  try {
    const transaction = database.transaction([JOBS_STORE, FILES_STORE], "readwrite");
    transaction.objectStore(JOBS_STORE).delete(jobId);
    const files = transaction.objectStore(FILES_STORE);
    const keys = await requestResult(files.getAllKeys());
    for (const key of keys) if (typeof key === "string" && key.startsWith(jobId + ":")) files.delete(key);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function deletePersistedUploadFile(jobId: string, itemId: string): Promise<void> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(FILES_STORE, "readwrite");
    transaction.objectStore(FILES_STORE).delete(`${jobId}:${itemId}`);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}
