import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { expect, it, vi } from "vitest";
import { monitorCleanup } from "./cleanup-monitor.mjs";

const healthy = { due_now: 1, overdue: 0, repeated_leases: 0, longest_due_seconds: 4 };

it("checks health without claiming work or including unexpected fields", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: [{ ...healthy, key_name: "private" }] });
  const result = await monitorCleanup({ rpc }, undefined);
  expect(rpc.mock.calls).toEqual([["media_cleanup_health"]]);
  expect(result).toEqual({ operation: "media_cleanup", mode: "monitor", health: healthy, batch: null, alert: false });
});

it.each([
  [{ ...healthy, overdue: 1, longest_due_seconds: 1801 }],
  [{ ...healthy, repeated_leases: 1 }],
  [{ ...healthy, due_now: -1 }],
  [{ ...healthy, overdue: 2 }],
  [{}],
  [null],
])("alerts on stalled work or invalid health data", async data => {
  const result = await monitorCleanup({ rpc: async () => ({ data: data === null ? [] : [data] }) }, undefined);
  expect(result.alert).toBe(true);
});

it("keeps processing on a monitoring outage without leaking failure details", async () => {
  const rpc = vi.fn().mockRejectedValueOnce(new Error("private"))
    .mockResolvedValueOnce({ data: [] });
  const result = await monitorCleanup({ rpc }, vi.fn());
  expect(rpc.mock.calls).toEqual([["media_cleanup_health"], ["claim_media_cleanup"]]);
  expect(result).toEqual({ operation: "media_cleanup", mode: "worker", health: null, batch: { leased: 0, failed: 0 }, alert: true });
});

it("alerts on an acknowledgment rejected after lease takeover", async () => {
  const rpc = vi.fn().mockResolvedValueOnce({ data: [healthy] })
    .mockResolvedValueOnce({ data: [{ ticket: "old", key_name: "families/10000000-0000-4000-8000-000000000001/videos/test.mp4" }] })
    .mockResolvedValueOnce({ error: { code: "PT409" } });
  const result = await monitorCleanup({ rpc }, vi.fn());
  expect(result.alert).toBe(true);
  expect(result.batch).toEqual({ leased: 1, failed: 1 });
});

it("runs the read-only command without R2 credentials and contacts only the health RPC", async () => {
  const paths: string[] = [];
  const server = createServer((req, res) => {
    paths.push(req.url ?? "");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify([healthy]));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test port");
    const { stdout } = await promisify(execFile)(process.execPath, ["scripts/cleanup-media.mjs", "--monitor-only"], {
      timeout: 5000,
      env: { NODE_ENV: "test", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + address.port, SUPABASE_SERVICE_ROLE_KEY: "fixture" },
    });
    expect(paths).toEqual(["/rest/v1/rpc/media_cleanup_health"]);
    expect(JSON.parse(stdout)).toEqual({ operation: "media_cleanup", mode: "monitor", health: healthy, batch: null, alert: false });
  } finally {
    server.close();
  }
}, 10000);
