import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(), head: vi.fn(), verify: vi.fn(),
}));
vi.mock("@/lib/r2", () => ({ headObject: mock.head }));
vi.mock("@/lib/env", () => ({ requireEnv: () => "test" }));
vi.mock("@/lib/upload-auth", () => ({ verifyUploadAuthorization: mock.verify }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    auth: { getUser: () => ({ data: { user: { id: "parent" } } }) },
    rpc: mock.rpc,
    from: () => ({
      select() { return this; },
      eq() { return this; },
      maybeSingle: () => ({ data: { date_of_birth: "2020-01-01" } }),
    }),
  }),
}));

const id = "10000000-0000-4000-8000-000000000001";
function submit() {
  return POST(new Request("https://example.invalid", {
    method: "POST", body: JSON.stringify({
      familyId: id, childId: id, importId: id, occurredAt: "2022-01-01T00:00:00Z",
      items: [{ objectKey: `families/${id}/moments/a.jpg`, kind: "moment_image",
        size: 200, mimeType: "image/jpeg", contentHash: "a".repeat(64),
        hashAlgorithm: "sha256", authorization: "x".repeat(32) }],
    }),
  }));
}
beforeEach(() => {
  vi.resetAllMocks();
  mock.rpc.mockResolvedValueOnce({ data: true }).mockResolvedValue({ data: id });
  mock.verify.mockReturnValue(true);
  mock.head.mockResolvedValue({ size: 200, contentType: "image/jpeg" });
});
it("verifies the original before publishing", async () => {
  expect((await submit()).status).toBe(200);
  expect(mock.rpc).toHaveBeenLastCalledWith("finalize_memory_import", expect.objectContaining({ p_import: id }));
  expect(mock.head.mock.invocationCallOrder[0]).toBeLessThan(mock.rpc.mock.invocationCallOrder[1]);
});
it("avoids storage calls on invalid authorization", async () => {
  mock.verify.mockReturnValue(false);
  expect((await submit()).status).toBe(403);
  expect(mock.head).not.toHaveBeenCalled();
});
it.each([[201,"image/jpeg"],[200,"video/mp4"]])("blocks mismatched metadata %s %s", async (size,contentType) => {
  mock.head.mockResolvedValue({ size, contentType });
  expect((await submit()).status).toBe(409);
  expect(mock.rpc).toHaveBeenCalledTimes(1);
});
it("leaves unverified uploads retryable", async () => {
  mock.head.mockRejectedValue(new Error("offline"));
  expect((await submit()).status).toBe(503);
  expect(mock.rpc).toHaveBeenCalledTimes(1);
});
