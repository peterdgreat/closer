export type PeriodMoment = { id: string; occurred_at: string };
export type PeriodMedia = { moment_id: string };
export type MemoryPeriodCount = { key: string; year: number; month: number; count: number };

export function countMediaByMemoryMonth(
  moments: PeriodMoment[],
  media: PeriodMedia[],
): MemoryPeriodCount[] {
  const monthByMoment = new Map<string, string>();
  const periodByKey = new Map<string, MemoryPeriodCount>();

  for (const moment of moments) {
    const date = new Date(moment.occurred_at);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    monthByMoment.set(moment.id, key);
    if (!periodByKey.has(key)) periodByKey.set(key, { key, year, month, count: 0 });
  }

  for (const row of media) {
    const key = monthByMoment.get(row.moment_id);
    const period = key ? periodByKey.get(key) : undefined;
    if (period) period.count += 1;
  }

  return [...periodByKey.values()]
    .filter((period) => period.count > 0)
    .sort((left, right) => right.year - left.year || right.month - left.month);
}