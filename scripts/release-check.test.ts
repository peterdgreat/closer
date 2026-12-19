import { expect, it } from "vitest";
import { assess } from "./release-check.mjs";

const commit = "a".repeat(40);
const checks = Object.fromEntries(assess({ commit, phase: "pilot", openPrivacyOrDataLossIncidents: 0 }, commit)
  .blockers.map(key => [key, true]));
const report = { checks, commit, phase: "pilot", openPrivacyOrDataLossIncidents: 0 };
it("requires evidence for the current commit", () => {
  expect(assess(report, commit).decision).toBe("READY_FOR_OWNER_REVIEW");
  expect(assess(report, "b".repeat(40)).decision).toBe("HOLD");
  expect(assess({ ...report, checks: { ...checks, restore: false } }, commit).blockers).toContain("restore");
  expect(assess({ ...report, openPrivacyOrDataLossIncidents: 1 }, commit).decision).toBe("HOLD");
});
it("does not extrapolate an expansion decision from a missing pilot", () => {
  expect(assess({ ...report, phase: "expand" }, commit).blockers).toContain("inviteToView");
});
it("rejects impossible pilot counts", () => {
  const metric = { attempts: 5, successes: 5, target: 0.9 };
  const review = { ...report, phase: "expand", checks: { ...checks, pilotReview: true },
    metrics: { inviteToView: metric, upload: metric, playback: { ...metric, successes: 6 } } };
  expect(assess(review, commit).blockers).toEqual(["playback"]);
});
