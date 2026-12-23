import { expect, it, vi } from "vitest";
import { GET } from "./route";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

it.each([
  ["member lookup failed", null, true, false, 503],
  ["member removed", false, false, false, 403],
  ["child lookup failed", true, false, true, 503],
  ["child removed", true, false, false, 404],
] as const)("distinguishes access loss from outages when %s", async (_, member, memberError, childError, status) => {
  const from = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: async () => ({ data: null, error: childError && { message: "private details" } }),
  });
  createClient.mockReturnValue({
    auth: { getUser: async () => ({ data: { user: { id: "viewer" } } }) },
    rpc: async () => ({ data: member, error: memberError && { message: "private details" } }),
    from,
  });
  const query = new URLSearchParams({
    familyId: crypto.randomUUID(), childId: crypto.randomUUID(), since: new Date().toISOString(),
  });
  const response = await GET(new Request(`https://example.test/api/moments/updates?${query}`));
  expect(response.status).toBe(status);
  expect(await response.text()).not.toContain("private details");
  expect(from).toHaveBeenCalledTimes(member ? 1 : 0);
});
