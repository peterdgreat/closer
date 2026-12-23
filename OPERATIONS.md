# Closer operations and release gates

## Isolation and deployment

Keep development, staging and production in different Supabase projects and private R2 buckets. Use separate bucket-scoped credentials, approved app origins and OAuth callbacks for each. Do not use public R2 domains. Restrict CORS to the exact frontend origins. Keep the worker's Supabase service role credential out of frontend builds. Generate a separate high-entropy readiness secret per environment. Keep it out of URLs. Revoke old credentials after verifying the replacements.

1. Record the commit, migration ledger, environment, restore point, rollback operator and current app build. Compare names and SQL as described in tests/db/README.md. Stop on unexplained differences.
2. On staging, deploy the privacy-compatible invitation page before the preview change. Apply authorization, atomic import, cleanup queue and atomic edit migrations in order. Start the protected cleanup worker. Deploy the corresponding application build. Use a maintenance window for mixed client versions. Require a reload of old editing clients.
3. Run the synthetic family journey, verify a second profile cannot access the first, check ready status and verify successful cleanup after the grace period. Roll back to the previously tested app version in staging and repeat checks before restoring the candidate. Do not deploy an older writer that publishes incomplete media. If needed, freeze writes at the ingress and use a reviewed forward fix.
4. Require a green gate, a successful staging rehearsal, a verified restore and independent sign-off before production. Review permissions on main and enable required status checks. Never roll back by removing restrictive policies.

## Monitoring

Use /api/health for process liveness only. A private monitor should call GET /api/health/ready with the Authorization bearer header set from CLOSER_READINESS_SECRET. It tests the public preview RPC with an empty token and a bounded R2 listing under health/. It does not test uploads. Missing credentials yield 404. An unhealthy dependency yields 503. Set CLOSER_METRICS=1 for operation name, HTTP status and elapsed milliseconds for readiness, media signing, polling and import finalization. Strip path parameters, query strings, headers, bodies and response data at the logging provider. Never log signed links or child details.

Proposed initial alerts, subject to staging calibration:
- Two consecutive failed one-minute readiness checks or over 2% server failures for five minutes with at least 50 requests. Check the last release and downstream availability, then freeze writes if integrity is uncertain.
- Any cross-family access, incorrect child association or lost memory. Halt rollout immediately, restrict the affected route, preserve redacted evidence, involve the incident owner and verify isolation before restoring access.
- Cleanup waiting beyond 30 minutes from its due time or more than five failed leases. Check worker logs, scope, queue and storage. Follow tests/db/README.md. Verify partial failures recover. Never delete by prefix.

Before pilot, use synthetic accounts on staging to measure p50/p95 for a 40-key signing batch, scrolling multiple pages and visible-tab polling. Increase concurrency in controlled steps, stop on errors, and record request counts, transferred bytes, worker backlog and cost. Establish alert routes, budgets and an on-call owner with the team. No customer data in load tests.

## Restore rehearsal

The CI database job streams a disposable dump to a separate database and verifies role isolation and media counts. This does not prove recovery of hosted identities or private R2 objects.

1. Record backup time, latest committed synthetic memory and deletion ledger. Restore into a restricted project and bucket disconnected from outbound notifications and real users.
2. Reconcile the media manifest against checksums from a separate protected backup. Verify original and derivative access under parent, relative and removed identities. Replay deletions since the snapshot before allowing reads. Do not restore retired objects, expired invites or stale credentials.
3. Record actual downtime, data gap and missing objects. Verify a second operator can repeat the drill. Destroy the isolated test data after sign-off. Release requires agreed recovery targets and evidence they were met.

Retention and export decisions must cover account closure, guardian changes, local recovery, storage versions, backups and user-requested deletion. An authorized owner must approve deadlines and any exceptions before pilot.

## R2 connection check

Use a development bucket and an R2 Object Read & Write token restricted to it. Keep the access key ID and secret access key in the ignored .env.dev. Run `node --env-file=.env.dev scripts/verify-r2.mjs` with Node 22.12 or later. The script writes a random synthetic text object under checks/, requires an identical signed read, rejects unsigned access and removes the test object. It does not test browser CORS or media playback. Confirm both from the approved application origin before release.

## Cleanup monitoring

Apply the cleanup_monitoring migration before updating the worker. Run
`node scripts/cleanup-media.mjs --monitor-only` from an independent protected
monitor every five minutes. Supply the project URL and service role key only
to that process. This mode never claims a lease and needs no R2 credentials.
Keep `npm run cleanup:media` on the separate worker schedule. Never omit
`--monitor-only` on the monitor.

Page on a nonzero exit, an alert flag, or two missing scheduled reports.
The health snapshot precedes leasing. It reports eligible jobs, jobs more
than 30 minutes late, active jobs with more than five lease attempts, and
seconds since the oldest current due time. A lease moves the deadline, so
the last value cannot measure total time since a deletion. Missing health
data raises an alert even if the worker successfully drains a batch.
An obsolete ticket returns a conflict. Check for overlapping workers and
verify the current lease before investigating retries. Do not reset tickets.
Only send aggregate counts and status to the alert destination.
