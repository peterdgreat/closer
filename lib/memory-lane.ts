import { formatChildAgeAt } from "./age";

const DAY_MS = 1000 * 60 * 60 * 24;

export type MemoryLaneChapter<T> = {
  key: string;
  title: string;
  ageLabel: string;
  rangeLabel: string;
  moments: T[];
};

export function compareMemoryOrder<T extends { occurred_at: string; id?: string }>(left: T, right: T): number {
  if (left.occurred_at !== right.occurred_at) return left.occurred_at < right.occurred_at ? 1 : -1;
  if (!left.id || !right.id) return 0;
  return left.id < right.id ? 1 : left.id > right.id ? -1 : 0;
}

function dayDistance(dateOfBirth: string, occurredAt: string): number {
  const birth = new Date(`${dateOfBirth}T00:00:00Z`);
  const occurred = new Date(occurredAt);
  const occurredDay = new Date(Date.UTC(
    occurred.getUTCFullYear(),
    occurred.getUTCMonth(),
    occurred.getUTCDate(),
  ));
  return Math.floor((occurredDay.getTime() - birth.getTime()) / DAY_MS);
}

const dateRange = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function chapterFor(dateOfBirth: string, occurredAt: string): { key: string; title: string } {
  const days = dayDistance(dateOfBirth, occurredAt);
  if (days === 0) return { key: "beginning", title: "The beginning" };
  if (days < 0) return { key: "before-birth", title: "Before birth" };
  if (days < 7) return { key: "first-week", title: "First week" };
  if (days < 56) {
    const week = Math.floor(days / 7);
    return { key: `week-${week}`, title: `Week ${week}` };
  }

  const occurred = new Date(occurredAt);
  const birth = new Date(`${dateOfBirth}T00:00:00Z`);
  const months =
    (occurred.getUTCFullYear() - birth.getUTCFullYear()) * 12
    + occurred.getUTCMonth() - birth.getUTCMonth()
    - (occurred.getUTCDate() < birth.getUTCDate() ? 1 : 0);
  const monthLabel = months === 1 ? "1 month" : `${months} months`;
  return { key: `month-${months}`, title: monthLabel };
}

export function groupMemoryLane<T extends { occurred_at: string }>(
  moments: T[],
  dateOfBirth: string,
): MemoryLaneChapter<T>[] {
  const sorted = [...moments].sort(compareMemoryOrder);
  const groups = new Map<string, MemoryLaneChapter<T>>();

  for (const moment of sorted) {
    const chapter = chapterFor(dateOfBirth, moment.occurred_at);
    const existing = groups.get(chapter.key);
    if (existing) {
      existing.moments.push(moment);
      continue;
    }

    groups.set(chapter.key, {
      key: chapter.key,
      title: chapter.title,
      ageLabel: formatChildAgeAt(dateOfBirth, moment.occurred_at),
      rangeLabel: "",
      moments: [moment],
    });
  }

  // Map insertion order follows the newest-first sort. Dates use the same UTC days as age grouping.
  return [...groups.values()].map((group) => {
    const newest = new Date(group.moments[0].occurred_at);
    const oldest = new Date(group.moments[group.moments.length - 1].occurred_at);
    return { ...group, rangeLabel: dateRange.formatRange(oldest, newest) };
  });
}

export function memoryActionLabel(action: "React" | "Comments", count: number): string {
  if (!count) return action;
  const noun = action === "React" ? "reaction" : "comment";
  return `${action}, ${count} ${noun}${count === 1 ? "" : "s"}`;
}
