// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Login from "@/app/login/page";
import InvitePage from "@/app/invite/[token]/page";
import { GET } from "@/app/auth/callback/route";
import { authDestination } from "@/lib/auth-destination";

const { otp, oauth, exchange, rpc, getUser, selectFamily } = vi.hoisted(() => ({
  otp: vi.fn(), oauth: vi.fn(), exchange: vi.fn(), rpc: vi.fn(), getUser: vi.fn(), selectFamily: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { signInWithOtp: otp, signInWithOAuth: oauth }, rpc }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({ auth: { exchangeCodeForSession: exchange, getUser }, rpc }),
}));
vi.mock("@/app/select-family", () => ({ selectFamily }));

const params = Promise.resolve({ token: "synthetic" });
const preview = {
  intended_relationship: "grandparent", expires_at: "2099-01-01", accepted_at: null,
  child_name: "hidden", family_name: "hidden", inviter_name: "hidden",
};
beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/login?next=%2Finvite%2Fsynthetic");
  getUser.mockResolvedValue({ data: { user: null } });
  exchange.mockResolvedValue({ error: null });
});
afterEach(cleanup);

it.each(["Google", "email"])("returns from %s to the explicit join step", async (method) => {
  const user = userEvent.setup();
  rpc.mockResolvedValue({ data: [preview] });
  render(await InvitePage({ params }));
  expect(document.body.textContent).not.toContain("hidden");
  expect(screen.getByRole("link").getAttribute("href")).toBe(location.pathname + location.search);
  cleanup();
  render(<Login />);
  let url: URL;
  if (method === "Google") {
    oauth.mockResolvedValue({ error: null });
    await user.dblClick(screen.getByText("Continue with Google"));
    expect(oauth).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Email me a sign-in link")).toBeDefined();
    url = new URL(oauth.mock.calls[0][0].options.redirectTo);
  } else {
    otp.mockResolvedValue({ error: null });
    await user.type(screen.getByRole("textbox"), "demo@example.org");
    await user.dblClick(screen.getByText("Email me a sign-in link"));
    expect(otp).toHaveBeenCalledTimes(1);
    url = new URL(otp.mock.calls[0][0].options.emailRedirectTo);
  }
  expect(url.pathname).toBe("/auth/callback");
  url.searchParams.set("code", "fixture");
  expect((await GET(new Request(url))).headers.get("location")).toBe(location.origin + "/invite/synthetic");
  cleanup();
  getUser.mockResolvedValue({ data: { user: { id: "viewer" } } });
  render(await InvitePage({ params }));
  expect(rpc).toHaveBeenCalledTimes(2);
  rpc.mockResolvedValueOnce({ data: "invited-family" });
  selectFamily.mockReturnValue(new Promise(() => {}));
  await user.dblClick(screen.getByText("Join this family"));
  expect(rpc).toHaveBeenCalledTimes(3);
  expect(selectFamily).toHaveBeenCalledWith("invited-family");
});

it("retains the email and associates a safe error with the field through retry", async () => {
  const user = userEvent.setup();
  otp.mockRejectedValueOnce(new Error("sensitive")).mockResolvedValueOnce({ error: null });
  render(<Login />);
  const field = screen.getByRole("textbox") as HTMLInputElement;
  await user.type(field, "demo@example.org");
  await user.click(screen.getByText("Email me a sign-in link"));
  expect(field.value).toBe("demo@example.org");
  expect(field.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
  expect(document.body.textContent).not.toContain("sensitive");
  await user.click(screen.getByText("Email me a sign-in link"));
  expect(otp).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status")).toBeDefined();
});

it.each([null, { ...preview, expires_at: "2000-01-01" }, { ...preview, accepted_at: "2026-01-01" }])(
  "offers safe recovery for revoked, expired and reused invitations %#", async (row) => {
    rpc.mockResolvedValue({ data: row ? [row] : [] });
    render(await InvitePage({ params }));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Ask the parent by email").getAttribute("href")).not.toContain("synthetic");
    expect(document.body.textContent).not.toContain("hidden");
  },
);
it("keeps only the intended local destination on callback failure", async () => {
  exchange.mockResolvedValue({ error: new Error("sensitive") });
  const result = await GET(new Request(location.origin + "/auth/callback?code=fixture&next=/invite/synthetic"));
  expect(result.headers.get("location")).toBe(location.href.replace("?next=", "?error=auth&next="));
  for (const path of ["//external.example", "/invite/../login", "/invite/a?next=b", "/auth/callback"]) {
    expect(authDestination(path)).toBe("/home");
  }
});
