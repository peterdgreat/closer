const DAY_MS = 1000 * 60 * 60 * 24;

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function parseDob(dateOfBirth: string | Date): Date {
  if (dateOfBirth instanceof Date) {
    return startOfUtcDay(dateOfBirth);
  }
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  if (!year || !month || !day) {
    return startOfUtcDay(new Date(dateOfBirth));
  }
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatChildAge(dateOfBirth: string | Date, now = new Date()): string {
  const dob = parseDob(dateOfBirth);
  const today = startOfUtcDay(now);
  const days = Math.floor((today.getTime() - dob.getTime()) / DAY_MS);

  if (days < 0) return "arriving soon";
  if (days === 0) return "newborn";
  if (days === 1) return "1 day old";
  if (days < 14) return `${days} days old`;

  const weeks = Math.floor(days / 7);
  if (weeks < 8) return weeks === 1 ? "1 week old" : `${weeks} weeks old`;

  const months =
    (today.getUTCFullYear() - dob.getUTCFullYear()) * 12 +
    (today.getUTCMonth() - dob.getUTCMonth()) -
    (today.getUTCDate() < dob.getUTCDate() ? 1 : 0);

  if (months < 12) return months === 1 ? "1 month old" : `${months} months old`;

  const years = Math.floor(months / 12);
  return years === 1 ? "1 year old" : `${years} years old`;
}

export function formatChildHeading(name: string, dateOfBirth: string | Date, now = new Date()): string {
  return `${name} • ${formatChildAge(dateOfBirth, now)}`;
}

function parseDate(dateLike: string | Date): Date {
  if (dateLike instanceof Date) return startOfUtcDay(dateLike);
  const [year, month, day] = (dateLike.split("T")[0]).split("-").map(Number);
  if (year && month && day) return new Date(Date.UTC(year, month - 1, day));
  return startOfUtcDay(new Date(dateLike));
}

function parseDateTime(dateLike: string | Date): Date {
  if (dateLike instanceof Date) return new Date(dateLike.getTime());
  return new Date(dateLike);
}

/**
 * Format the child's age at a specific historical moment using occurred_at.
 * Uses the same strategy as formatChildAge but anchored to a past date,
 * not today.
 *
 * Rules match V0.1 formatChildAge:
 *   - birth day:      "Day 1"
 *   - days 2..13:     "N days old"
 *   - weeks 2..7:     "N weeks old"
 *   - months 1..23:   "N months old"
 *   - years >= 1:     "N years old"
 */
export function formatChildAgeAt(
  dateOfBirth: string | Date,
  occurredAt: string | Date,
): string {
  const dob = parseDate(dateOfBirth);
  const anchor = startOfUtcDay(parseDateTime(occurredAt));

  const days = Math.floor((anchor.getTime() - dob.getTime()) / DAY_MS);
  if (days < 0) return "before they were born";
  if (days === 0) return "Day 1";
  if (days === 1) return "1 day old";
  if (days < 14) return `${days} days old`;

  const weeks = Math.floor(days / 7);
  if (weeks < 8) return weeks === 1 ? "1 week old" : `${weeks} weeks old`;

  const months =
    (anchor.getUTCFullYear() - dob.getUTCFullYear()) * 12 +
    (anchor.getUTCMonth() - dob.getUTCMonth()) -
    (anchor.getUTCDate() < dob.getUTCDate() ? 1 : 0);

  if (months < 12) return months === 1 ? "1 month old" : `${months} months old`;

  const years = Math.floor(months / 12);
  return years === 1 ? "1 year old" : `${years} years old`;
}

export function formatChildHeadingAt(
  name: string,
  dateOfBirth: string | Date,
  occurredAt: string | Date,
): string {
  return `${name} • ${formatChildAgeAt(dateOfBirth, occurredAt)}`;
}

// ---------------------------------------------------------------------------
// Date validation helpers (client + server shared)
// Mirror of the DB triggers so the client can fail fast with helpful errors
// before a round trip.
// ---------------------------------------------------------------------------

export type OccurredAtValidation =
  | { ok: true }
  | { ok: false; error: "future" | "before_birth" };

export function validateOccurredAt(params: {
  occurredAt: Date;
  childDateOfBirth: string | Date;
  now?: Date;
  clockSkewBufferMs?: number;
}): OccurredAtValidation {
  const now = params.now ?? new Date();
  const buffer = params.clockSkewBufferMs ?? 10 * 60 * 1000;
  const futureCutoff = now.getTime() + buffer;

  if (params.occurredAt.getTime() > futureCutoff) {
    return { ok: false, error: "future" };
  }

  const dob = parseDate(params.childDateOfBirth).getTime();
  if (params.occurredAt.getTime() < dob) {
    return { ok: false, error: "before_birth" };
  }

  return { ok: true };
}

export function occurredAtValidationMessage(
  result: OccurredAtValidation,
  childName = "the child",
): string | null {
  if (result.ok) return null;
  if (result.error === "future") return "Memory date can't be in the future.";
  return `Memory date can't be before ${childName} was born.`;
}

/**
 * Friendly quick-preset values for the "When did this happen?" picker.
 * Values are ISO strings in the browser's local date (midnight local), which
 * the supabase timestamptz column will store correctly as UTC boundaries.
 */
export type OccurredPreset = "today" | "yesterday" | "custom";

export function presetDate(preset: OccurredPreset, now = new Date()): Date {
  const localMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    0,
    0,
    0,
  );
  if (preset === "today") return localMidnight;
  if (preset === "yesterday") return new Date(localMidnight.getTime() - DAY_MS);
  return localMidnight;
}
