import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { updateSession } from "./middleware";

vi.mock("./public-env", () => ({ getSupabasePublicEnv: () => ({ url: "", anonKey: "" }) }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: "viewer" } } }) } }),
}));

it("preserves a pending invitation when a signed-in visitor reaches login", async () => {
  const result = await updateSession(new NextRequest("https://example.org/login?next=%2Finvite%2Fsynthetic&error=auth"));
  expect(result.headers.get("location")).toBe("https://example.org/invite/synthetic");
});
