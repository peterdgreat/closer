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

  if (months < 24) return months === 1 ? "1 month old" : `${months} months old`;

  const years = Math.floor(months / 12);
  return years === 1 ? "1 year old" : `${years} years old`;
}

export function formatChildHeading(name: string, dateOfBirth: string | Date, now = new Date()): string {
  return `${name} • ${formatChildAge(dateOfBirth, now)}`;
}
