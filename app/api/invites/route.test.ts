import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const db = vi.hoisted(() => ({
  auth: { getUser: vi.fn() }, rpc: vi.fn(), from: vi.fn(),
  insert: vi.fn(), select: vi.fn(), single: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => db }));
const familyId = "10000000-0000-4000-8000-000000000001";
function invite() {
  return POST(new Request("https://example.invalid/api/invites", {
    method: "POST", body: JSON.stringify({ familyId, relationship: "aunt" }),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  db.auth.getUser.mockResolvedValue({ data: { user: { id: "parent" } } });
  db.rpc.mockResolvedValue({ data: true });
  for (const method of [db.from, db.insert, db.select]) method.mockReturnValue(db);
});

it("rejects anonymous creation", async () => {
  db.auth.getUser.mockResolvedValue({ data: { user: null } });
  expect((await invite()).status).toBe(401);
  expect(db.rpc).not.toHaveBeenCalled();
});

it.each([false, null])("requires a positive parent check (%s)", async data => {
  db.rpc.mockResolvedValue({ data });
  expect((await invite()).status).toBe(403);
  expect(db.from).not.toHaveBeenCalled();
});

it("fails closed if membership cannot be verified", async () => {
  db.rpc.mockResolvedValue({ error: { message: "internal" } });
  expect((await invite()).status).toBe(503);
  expect(db.from).not.toHaveBeenCalled();
});

it("does not reflect database details", async () => {
  db.single.mockResolvedValue({ error: { message: "private details" } });
  const response = await invite();
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("private details");
});

it("scopes creation to the authenticated parent and prevents caching", async () => {
  db.single.mockResolvedValue({ data: { token: "test" } });
  const response = await invite();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(db.rpc).toHaveBeenCalledWith("is_family_parent", { p_family_id: familyId });
  expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
    family_id: familyId, inviter_id: "parent", intended_relationship: "aunt",
    token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
  }));
});

it("reports the shared database quota without leaking backend details", async () => {
  db.single.mockResolvedValue({ error: { code: "PT429", message: "private" } });
  const res = await invite();
  expect(res.status).toBe(429);
  expect(res.headers.get("Retry-After")).toBe("3600");
  expect(await res.text()).not.toContain("private");
});

it("handles removal between authorization and insertion", async () => {
  db.single.mockResolvedValue({ error: { code: "42501" } });
  expect((await invite()).status).toBe(403);
});
