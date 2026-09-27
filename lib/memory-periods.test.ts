import { describe, expect, it } from "vitest";
import { countMediaByMemoryMonth } from "./memory-periods";

describe("countMediaByMemoryMonth", () => {
  it("counts photos/videos, not grouped moments, by occurred_at month", () => {
    const periods = countMediaByMemoryMonth([
      { id: "aug-1", occurred_at: "2026-08-20T10:00:00.000Z" },
      { id: "aug-2", occurred_at: "2026-08-21T10:00:00.000Z" },
      { id: "sep-1", occurred_at: "2026-09-01T10:00:00.000Z" },
    ], [
      { moment_id: "aug-1" },
      { moment_id: "aug-1" },
      { moment_id: "aug-1" },
      { moment_id: "aug-2" },
      { moment_id: "sep-1" },
      { moment_id: "sep-1" },
    ]);

    expect(periods).toEqual([
      { key: "2026-09", year: 2026, month: 9, count: 2 },
      { key: "2026-08", year: 2026, month: 8, count: 4 },
    ]);
  });

  it("omits months with no visible media and ignores orphan media references", () => {
    const periods = countMediaByMemoryMonth([
      { id: "empty-month", occurred_at: "2026-07-01T00:00:00.000Z" },
    ], [{ moment_id: "orphan" }]);
    expect(periods).toEqual([]);
  });
});