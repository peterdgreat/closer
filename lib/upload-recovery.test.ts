import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PersistedUploadJob } from "./upload-persistence";

let recovery: typeof import("./upload-persistence");
const entries = new Map<string, string>();
let full = false;

beforeEach(async () => {
  vi.resetModules();
  entries.clear();
  full = false;
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("localStorage", {
    get length() { return entries.size; },
    key: (n: number) => [...entries.keys()][n] ?? null,
    setItem(k: string, v: string) {
      if (full) throw new DOMException("Storage full", "QuotaExceededError");
      entries.set(k, v);
    },
    getItem: (k: string) => entries.get(k) ?? null,
    removeItem: (k: string) => entries.delete(k),
  });
  recovery = await import("./upload-persistence");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function save(id: string, userId = "parent", familyId = "family") {
  const file = new File(["abc"], "synthetic.jpg", { type: "image/jpeg" });
  const occurredAt = new Date().toISOString();
  const job: PersistedUploadJob = {
    id, userId, familyId, childId: "child", status: "queued", updatedAt: Date.now(), occurredAt,
    items: [{ id: "item", name: file.name, size: file.size, type: file.type, lastModified: file.lastModified,
      contentHash: "synthetic", kind: "moment_image", orphanKeys: [], occurredAt }],
  };
  await recovery.persistUploadJob({ job, files: new Map([["item", file]]) });
  await recovery.updatePersistedUploadJob(job);
  return job;
}

async function storedKeys() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("closer-upload-recovery");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    const tx = db.transaction(["jobs", "files"]);
    return await Promise.all(["jobs", "files"].map(name => new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = tx.objectStore(name).getAllKeys();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    })));
  } finally {
    db.close();
  }
}

it("erases both stores even if the cross-tab notification fails", async () => {
  const job = await save("mine");
  expect(await storedKeys()).toEqual([["mine"], ["mine:item"]]);
  full = true;
  await expect(recovery.purgeUploadRecovery()).rejects.toThrow();
  await recovery.updatePersistedUploadJob(job);
  expect(await storedKeys()).toEqual([[], []]);
  expect([...entries.keys()].filter(k => k.startsWith("closer-upload-"))).toEqual([]);
});

it("reads only the current account and family files after restart", async () => {
  await save("mine");
  await save("other", "relative");
  await save("another", "parent", "second");
  vi.resetModules();
  const restarted = await import("./upload-persistence");
  const all = vi.spyOn(IDBObjectStore.prototype, "getAll");
  const get = vi.spyOn(IDBObjectStore.prototype, "get");
  const jobs = await restarted.listPersistedUploads("parent", "family");
  expect(jobs.map(r => r.job.id)).toEqual(["mine"]);
  expect(await jobs[0].files.get("item")?.text()).toBe("abc");
  expect(all.mock.instances.map(store => (store as IDBObjectStore).name)).not.toContain("files");
  expect(get.mock.calls.map(([key]) => key)).toEqual(["mine:item"]);
});

it("removes expired records and bytes even when another user signs in", async () => {
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now - 31 * 86400000);
  await save("expired", "other");
  vi.restoreAllMocks();
  await save("active");
  await recovery.listPersistedUploads("parent", "family");
  expect(await storedKeys()).toEqual([["active"], ["active:item"]]);
});

it("requests the missing file after a quota-limited save", async () => {
  vi.stubGlobal("navigator", { storage: { estimate: async () => ({ quota: 10, usage: 10 }) } });
  await save("mine");
  expect(await storedKeys()).toEqual([["mine"], []]);
  const [restored] = await recovery.listPersistedUploads("parent", "family");
  expect(restored.job.status).toBe("needs_file");
});

it("removes completed jobs while preserving fresh jobs in another family", async () => {
  const job = await save("done");
  await recovery.updatePersistedUploadJob({ ...job, status: "completed" });
  await save("keep", "parent", "second");
  expect(await recovery.listPersistedUploads("parent", "family")).toEqual([]);
  expect(await storedKeys()).toEqual([["keep"], ["keep:item"]]);
  const [other] = await recovery.listPersistedUploads("parent", "second");
  expect(other.job.id).toBe("keep");
  expect(other.job.status).toBe("queued");
});

it("still deletes the selected file when fallback storage is unavailable", async () => {
  await save("remove");
  await save("keep");
  vi.stubGlobal("localStorage", {
    removeItem() { throw new DOMException("Blocked", "SecurityError"); },
  });
  await recovery.deletePersistedUploadJob("remove");
  expect(await storedKeys()).toEqual([["keep"], ["keep:item"]]);
});
