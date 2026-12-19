import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";
const { send, client } = vi.hoisted(() => ({ send: vi.fn(), client: vi.fn() }));
vi.mock("@/lib/r2", () => ({ bucket: () => "test", r2Client: client }));
const secret = "z".repeat(40);
const request = (token = secret) => new Request("https://example.invalid/api/health/ready", {
  headers: { Authorization: "Bearer " + token },
});
beforeEach(() => {
  vi.stubEnv("CLOSER_READINESS_SECRET", secret);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY","test");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json([])));
  client.mockReset().mockReturnValue({ send });
  send.mockReset().mockResolvedValue({});
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
it("does not probe dependencies without authorization", async () => {
  expect((await GET(request("x".repeat(40)))).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it("requires both dependencies", async () => {
  expect((await GET(request())).status).toBe(200);
  expect(send).toHaveBeenCalledOnce();
});
it("redacts failure details and credentials", async () => {
  vi.stubEnv("CLOSER_METRICS","1");
  const log = vi.spyOn(console,"info").mockImplementation(() => {});
  send.mockRejectedValue(new Error(secret));
  const response = await GET(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ ready:false });
  expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
});
it("fails closed on database errors", async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 503 }));
  expect((await GET(request())).status).toBe(503);
});

it("does not start a database request when storage configuration is missing", async () => {
  client.mockImplementationOnce(() => { throw new Error("Missing R2 configuration"); });
  const response = await GET(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ ready: false });
  expect(fetch).not.toHaveBeenCalled();
});

it("handles synchronous storage errors without leaving a rejected fetch unobserved", async () => {
  send.mockImplementationOnce(() => { throw new Error("Storage unavailable"); });
  vi.mocked(fetch).mockRejectedValueOnce(new Error("Database unavailable"));
  expect((await GET(request())).status).toBe(503);
});
