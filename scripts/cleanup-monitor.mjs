import { cleanupBatch } from "./cleanup-batch.mjs";

export async function cleanupHealth(db) {
  const { data, error } = await db.rpc("media_cleanup_health");
  if (error || !Array.isArray(data) || data.length !== 1) throw new Error("Cleanup metrics unavailable");
  const { due_now, overdue, repeated_leases, longest_due_seconds } = data[0];
  if (![due_now, overdue, repeated_leases, longest_due_seconds].every(n => Number.isSafeInteger(n) && n >= 0)
    || overdue > due_now) throw new Error("Invalid cleanup metrics");
  return { due_now, overdue, repeated_leases, longest_due_seconds };
}

export async function monitorCleanup(db, remove) {
  // Sample before leasing moves the next eligibility deadline forward.
  // A broken monitoring RPC must not interrupt deletion on older databases.
  const health = await cleanupHealth(db).catch(() => null);
  const batch = remove ? await cleanupBatch(db, remove) : null;
  const alert = !health || health.overdue > 0 || health.repeated_leases > 0 || Boolean(batch?.failed);
  return { operation: "media_cleanup", mode: remove ? "worker" : "monitor", health, batch, alert };
}
