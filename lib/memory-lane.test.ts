import { describe, expect, it } from "vitest";
import { compareMemoryOrder, groupMemoryLane, memoryActionLabel } from "./memory-lane";

describe("groupMemoryLane", () => {
  const moments = [
    { id: "month", occurred_at: "2026-10-20T12:00:00Z" },
    { id: "week-two", occurred_at: "2026-08-23T12:00:00Z" },
    { id: "birth", occurred_at: "2026-08-15T08:00:00Z" },
    { id: "week-two-again", occurred_at: "2026-08-24T08:00:00Z" },
  ];

  it("groups memories by meaningful age chapters and keeps newest first", () => {
    const chapters = groupMemoryLane(moments, "2026-08-15");

    expect(chapters.map((chapter) => chapter.title)).toEqual([
      "2 months",
      "Week 1",
      "The beginning",
    ]);
    expect(chapters[1]?.moments.map((moment) => moment.id)).toEqual([
      "week-two-again",
      "week-two",
    ]);
  });

  it("keeps the chapter number aligned with completed weeks", () => {
    const chapters = groupMemoryLane(
      [{ id: "three-weeks", occurred_at: "2026-09-05T12:00:00Z" }],
      "2026-08-15",
    );

    expect(chapters[0]?.title).toBe("Week 3");
    expect(chapters[0]?.ageLabel).toBe("3 weeks old");
  });

  it("uses the stable id tie-breaker for equal timestamps", () => {
    const sameTime = [
      { id: "id-a", occurred_at: "2026-08-20T12:00:00Z" },
      { id: "id-b", occurred_at: "2026-08-20T12:00:00Z" },
    ];

    expect([...sameTime].sort(compareMemoryOrder).map((moment) => moment.id)).toEqual([
      "id-b",
      "id-a",
    ]);
  });
});

describe("memoryActionLabel", () => {
  it.each([
    ["Comments", 0, "Comments"],
    ["Comments", 1, "Comments, 1 comment"],
    ["Comments", 2, "Comments, 2 comments"],
    ["React", 0, "React"],
    ["React", 1, "React, 1 reaction"],
    ["React", 3, "React, 3 reactions"],
  ] as const)("keeps %s identifiable with count %i", (action, count, expected) => {
    expect(memoryActionLabel(action, count)).toBe(expected);
  });
});

it("spans the oldest and newest capture dates in a chapter", () => {
  const [chapter] = groupMemoryLane([
    { occurred_at: "2026-06-12T00:01:00Z" },
    { occurred_at: "2026-06-18T23:59:00Z" },
  ], "2025-12-01");
  expect(chapter.title).toBe("6 months");
  expect(chapter.rangeLabel).toContain("12");
  expect(chapter.rangeLabel).toContain("18");
});

it("handles empty, single and 200-item albums without dropping or moving memories", () => {
  const birth = "2026-01-01";
  const rows = Array.from({ length: 200 }, (_, id) => ({
    id: String(id), occurred_at: new Date(Date.UTC(2026, 0, id + 1)).toISOString(),
  }));
  expect(groupMemoryLane([], birth)).toEqual([]);
  expect(groupMemoryLane([rows[0]], birth)[0].moments).toEqual([rows[0]]);
  expect(groupMemoryLane(rows, birth).flatMap((chapter) => chapter.moments)).toEqual([...rows].reverse());
});
