import { afterEach, expect, it, vi } from "vitest";
import { listPersistedUploads, purgeUploadRecovery } from "./upload-persistence";

afterEach(() => vi.unstubAllGlobals());
it("filters shared-device fallback jobs, expires old metadata and clears on signout", async () => {
  const entries = new Map<string,string>();
  vi.stubGlobal("localStorage", {
    get length() { return entries.size; },
    key: (n: number) => [...entries.keys()][n],
    setItem: (k: string, v: string) => entries.set(k, v),
    getItem: (k: string) => entries.get(k) ?? null,
    removeItem: (k: string) => entries.delete(k),
  });
  entries.set("unrelated", "keep");
  entries.set("closer-upload-recovery-index", JSON.stringify(["old","other","mine"]));
  for (const id of ["old","other","mine"]) {
    entries.set("closer-upload-job:" + id, JSON.stringify({
      id, familyId: "a", userId: id === "other" ? "two" : "one",
      updatedAt: id === "old" ? 1 : Date.now(), status: "queued",
    }));
  }
  expect((await listPersistedUploads("one","a")).map(r => r.job.id)).toEqual(["mine"]);
  expect(entries.has("closer-upload-job:old")).toBe(false);
  expect(await listPersistedUploads("one","b")).toEqual([]);
  await purgeUploadRecovery();
  expect([...entries.keys()].some(k => k.startsWith("closer-upload-"))).toBe(false);
  expect(entries.get("unrelated")).toBe("keep");
});
