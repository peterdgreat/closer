import { afterEach, expect, it, vi } from "vitest";
import { pollTimeline } from "./timeline-poll";

afterEach(() => vi.unstubAllGlobals());

const params = new URLSearchParams();

it.each([401, 403, 404])("hides stale content on HTTP %i", async (status) => {
  vi.stubGlobal("fetch", async () => new Response(null, { status }));
  expect(await pollTimeline(params)).toEqual({ state: "unavailable" });
});

it.each([429, 500, 503])("retries transient HTTP %i", async (status) => {
  vi.stubGlobal("fetch", async () => new Response(null, { status }));
  expect(await pollTimeline(params)).toEqual({ state: "retry" });
});

it("recovers after a dropped connection and malformed data", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError())
    .mockResolvedValueOnce(Response.json({ count: -1 }))
    .mockResolvedValueOnce(Response.json({ count: 2 }));
  vi.stubGlobal("fetch", fetcher);
  expect(await pollTimeline(params)).toEqual({ state: "retry" });
  expect(await pollTimeline(params)).toEqual({ state: "retry" });
  expect(await pollTimeline(params)).toEqual({ state: "current", count: 2 });
  expect(fetcher).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ cache: "no-store" }));
});
