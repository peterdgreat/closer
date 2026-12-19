// Offline decision aid. Never connects to production or sends invitations.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const required = [
  "ci", "dependencies", "branchProtection", "familyJourney", "deviceMatrix",
  "accessibility", "privacy", "stagingRollback", "restore", "alertDrill",
  "cleanupWorker", "costBudget", "cohortConsent", "releaseOwnerApproval",
];
export function assess(report, commit) {
  const blockers = [];
  if (!/^[0-9a-f]{40}$/.test(commit) || report?.commit !== commit) blockers.push("candidate");
  if (!["pilot", "expand"].includes(report?.phase)) blockers.push("phase");
  if (report?.openPrivacyOrDataLossIncidents !== 0) blockers.push("incidents");
  for (const field of required) {
    if (report?.checks?.[field] !== true) blockers.push(field);
  }
  if (report?.phase === "expand") {
    for (const metric of ["inviteToView", "upload", "playback"]) {
      const row = report?.metrics?.[metric];
      if (!Number.isSafeInteger(row?.attempts) || row.attempts < 1 ||
          !Number.isSafeInteger(row?.successes) || row.successes < 0 || row.successes > row.attempts ||
          !Number.isFinite(row?.target) || row.target <= 0 || row.target > 1 ||
          row.successes / row.attempts < row.target) blockers.push(metric);
    }
    if (report?.checks?.pilotReview !== true) blockers.push("pilotReview");
  }
  return { decision: blockers.length ? "HOLD" : "READY_FOR_OWNER_REVIEW", blockers };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = assess(JSON.parse(readFileSync(process.argv[2], "utf8")), process.argv[3]);
    console.log(JSON.stringify(result));
    if (result.blockers.length) process.exitCode = 1;
  } catch {
    console.error("HOLD. Supply a valid evidence file and candidate SHA.");
    process.exitCode = 2;
  }
}
