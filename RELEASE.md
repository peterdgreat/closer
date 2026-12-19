# Pilot decision record

**Current decision — HOLD.** The signed-in journey, independent restore, real-device results, alert routing, pilot consent and release owner review must be recorded before rollout. Automated tests alone do not establish these outcomes.

## Before inviting families

Freeze the candidate SHA after merging the reviewed PRs in dependency order. Record its CI run, dependency audit, migration versions, deployment and rollback IDs, tester roles and incident owner in the private release record. Confirm main requires the CI gate. Complete [the family journey](tests/journey/README.md) and [operations rehearsal](OPERATIONS.md) against that same version.

Review large text, keyboard navigation, visible focus, color contrast, VoiceOver and TalkBack. Log whether a relative joins, finds a video and comments without prompting. Exercise a suspended phone, expired links, two family spaces, interrupted uploads, storage exhaustion, sign-out and account switch. Record failures and retest on the final candidate.

## Pilot

Only the owner can authorize a cohort. Obtain informed consent and an opt-out path. Start with synthetic media. Do not invite anyone automatically. Agree thresholds, support coverage, incident response, storage budget and review date first. Stop for any unauthorized access, lost content, failed restore or unresolved deletion failure.

Use a private tally of attempts and successes for invitation to first view, upload to visible memory and playback to first frame. Count one attempt per participant task, not per network retry. Record support counts and storage totals separately. Do not collect names, tokens, URLs, photos, captions or children's details. Keep consent records outside telemetry.

## Reproducible review

Run `node scripts/release-check.mjs /path/to/private-evidence.json "$(git rev-parse HEAD)"`. Start with the following structure. Supply actual review results in the private record. The command lists missing checks and exits nonzero on hold. It checks declared inputs, not the authenticity of evidence, and never deploys.

```json
{
  "phase": "pilot",
  "commit": "",
  "openPrivacyOrDataLossIncidents": null,
  "checks": {
    "ci": false, "dependencies": false, "branchProtection": false,
    "familyJourney": false, "deviceMatrix": false, "accessibility": false,
    "privacy": false, "stagingRollback": false, "restore": false,
    "alertDrill": false, "cleanupWorker": false, "costBudget": false,
    "cohortConsent": false, "releaseOwnerApproval": false
  }
}
```

For expansion, use phase `expand`, add the reviewed `pilotReview` check and provide `metrics.inviteToView`, `metrics.upload` and `metrics.playback`. Each needs integer attempts and successes and the pre-agreed fractional target. The release owner must record the final decision, residual risks and next review date. A failed check means pause expansion, assign an owner and retest.
