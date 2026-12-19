import { it, expect, vi } from "vitest";
import { cleanupBatch } from "./cleanup-batch.mjs";

it("retries incomplete cleanup and acknowledges only complete groups", async () => {
  const base = "families/10000000-0000-4000-8000-000000000001/";
  const rpc = vi.fn().mockResolvedValueOnce({ data: [
    { key_name: base + "moments/a.png", ticket: "photo" },
    { key_name: base + "videos/b.mov", ticket: "video" },
  ] }).mockResolvedValue({});
  const remove = vi.fn(async (key: string) => {
    if (key.endsWith("-display.png")) throw new Error("outage");
  });
  expect(await cleanupBatch({ rpc }, remove)).toEqual({ leased: 2, failed: 1 });
  expect(remove).toHaveBeenCalledWith(base + "videos/b-poster.jpg");
  expect(remove).toHaveBeenCalledWith(base + "moments/a-thumbnail.png");
  expect(rpc).toHaveBeenCalledWith("ack_media_cleanup", { p_ticket: "video" });
  expect(rpc).not.toHaveBeenCalledWith("ack_media_cleanup", { p_ticket: "photo" });
});
