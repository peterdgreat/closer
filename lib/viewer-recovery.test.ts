import { expect, it } from "vitest";
import { SIGNED_VIEW_TTL_SECONDS } from "./media";
import { interactionError, shouldRenewView } from "./viewer-recovery";

const start = 1000;
const expiry = start + SIGNED_VIEW_TTL_SECONDS * 1000;
it("requests fresh access near expiry and after a long suspension", () => {
  expect(shouldRenewView(start, false, expiry - 15_000)).toBe(true);
  expect(shouldRenewView(start, false, expiry + 60_000)).toBe(true);
});
it("avoids download loops on fresh and repeatedly failing links", () => {
  expect(shouldRenewView(start, false, expiry - 15_001)).toBe(false);
  expect(shouldRenewView(start, true, expiry + 60_000)).toBe(false);
});
it.each(["42501", "PGRST116"])("gives access recovery guidance for %s", code => {
  expect(interactionError("comment", code)).toContain("Reload");
});
it("keeps internal errors out of the viewer", () => {
  expect(interactionError("comment", "internal")).toBe("Could not comment. Check your connection and try again.");
});
