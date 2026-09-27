import { describe, expect, it } from "vitest";
import {
  formatChildAge,
  formatChildAgeAt,
  formatChildHeading,
  formatChildHeadingAt,
  validateOccurredAt,
  occurredAtValidationMessage,
  presetDate,
} from "./age";

describe("formatChildAge", () => {
  const now = new Date("2026-09-06T12:00:00Z");

  it("describes a newborn", () => {
    expect(formatChildAge("2026-09-06", now)).toBe("newborn");
  });

  it("uses days, then weeks, then months", () => {
    expect(formatChildAge("2026-08-30", now)).toBe("7 days old");
    expect(formatChildAge("2026-08-16", now)).toBe("3 weeks old");
    expect(formatChildAge("2026-06-06", now)).toBe("3 months old");
  });

  it("uses years after one year", () => {
    expect(formatChildAge("2023-09-06", now)).toBe("3 years old");
    expect(formatChildAge("2025-09-06", now)).toBe("1 year old");
  });

  it("builds the child heading without storing age", () => {
    expect(formatChildHeading("Ethan", "2026-08-16", now)).toBe("Ethan • 3 weeks old");
  });
});

describe("formatChildAgeAt — child age at a historical moment", () => {
  it("shows Day 1 on birth date", () => {
    expect(formatChildAgeAt("2026-08-15", "2026-08-15T08:00:00Z")).toBe("Day 1");
  });

  it("shows '1 day old' the day after birth", () => {
    expect(formatChildAgeAt("2026-08-15", "2026-08-16T08:00:00Z")).toBe("1 day old");
  });

  it("uses days for the first 13 days", () => {
    expect(formatChildAgeAt("2026-08-15", "2026-08-20T08:00:00Z")).toBe("5 days old");
    expect(formatChildAgeAt("2026-08-15", "2026-08-27T23:00:00Z")).toBe("12 days old");
  });

  it("switches to weeks at week 2 through 7", () => {
    expect(formatChildAgeAt("2026-08-15", "2026-08-29T00:00:00Z")).toBe("2 weeks old");
    expect(formatChildAgeAt("2026-08-15", "2026-09-26T00:00:00Z")).toBe("6 weeks old");
  });

  it("switches to months after ~8 weeks", () => {
    expect(formatChildAgeAt("2026-05-15", "2026-09-06T00:00:00Z")).toBe("3 months old");
    expect(formatChildAgeAt("2025-12-01", "2026-03-01T00:00:00Z")).toBe("3 months old");
  });

  it("switches to years at 12 months", () => {
    expect(formatChildAgeAt("2025-09-06", "2026-09-06T00:00:00Z")).toBe("1 year old");
    expect(formatChildAgeAt("2024-09-06", "2026-09-06T00:00:00Z")).toBe("2 years old");
    expect(formatChildAgeAt("2020-01-15", "2026-09-06T00:00:00Z")).toBe("6 years old");
  });

  it("handles single values correctly", () => {
    expect(formatChildAgeAt("2025-09-06", "2026-09-06T00:00:00Z")).toBe("1 year old");
    expect(formatChildAgeAt("2026-08-09", "2026-09-06T00:00:00Z")).toBe("4 weeks old");
  });

  it("handles before they were born gracefully", () => {
    expect(formatChildAgeAt("2026-09-10", "2026-09-06T00:00:00Z")).toBe("before they were born");
  });

  it("builds the heading correctly for a historical moment", () => {
    expect(formatChildHeadingAt("Ethan", "2026-08-15", "2026-08-16T08:00:00Z")).toBe("Ethan • 1 day old");
  });
});

describe("validateOccurredAt — memory date guardrails", () => {
  const dob = "2026-08-15";
  const now = new Date("2026-09-06T12:00:00Z");

  it("accepts today", () => {
    const result = validateOccurredAt({
      occurredAt: new Date("2026-09-06T12:00:00Z"),
      childDateOfBirth: dob,
      now,
    });
    expect(result.ok).toBe(true);
  });

  it("accepts the birth date", () => {
    const result = validateOccurredAt({
      occurredAt: new Date("2026-08-15T00:00:00Z"),
      childDateOfBirth: dob,
      now,
    });
    expect(result.ok).toBe(true);
  });

  it("accepts a historical date (baby is currently 3 weeks, memory from day 1)", () => {
    const result = validateOccurredAt({
      occurredAt: new Date("2026-08-15T10:30:00Z"),
      childDateOfBirth: dob,
      now,
    });
    expect(result.ok).toBe(true);
  });

  it("rejects a date before the child was born", () => {
    const result = validateOccurredAt({
      occurredAt: new Date("2026-08-10T00:00:00Z"),
      childDateOfBirth: dob,
      now,
    });
    expect(result).toEqual({ ok: false, error: "before_birth" });
  });

  it("rejects a future date", () => {
    const result = validateOccurredAt({
      occurredAt: new Date("2026-09-08T00:00:00Z"),
      childDateOfBirth: dob,
      now,
    });
    expect(result).toEqual({ ok: false, error: "future" });
  });

  it("allows a 10-minute clock skew buffer into the future", () => {
    const buffer = validateOccurredAt({
      occurredAt: new Date("2026-09-06T12:05:00Z"),
      childDateOfBirth: dob,
      now,
    });
    expect(buffer.ok).toBe(true);

    const tooFar = validateOccurredAt({
      occurredAt: new Date("2026-09-06T12:20:00Z"),
      childDateOfBirth: dob,
      now,
    });
    expect(tooFar).toEqual({ ok: false, error: "future" });
  });

  it("provides human-readable messages", () => {
    expect(
      occurredAtValidationMessage({ ok: false, error: "future" }),
    ).toMatch(/future/);

    expect(
      occurredAtValidationMessage({ ok: false, error: "before_birth" }, "Luna"),
    ).toMatch(/Luna.*born/);

    expect(
      occurredAtValidationMessage({ ok: true }),
    ).toBeNull();
  });
});

describe("presetDate — date presets for the upload picker", () => {
  const now = new Date("2026-09-06T14:30:00Z");

  it("today returns the current instant and passes validation, even in the morning", () => {
    const morning = new Date(2026, 8, 6, 8, 30);
    const d = presetDate("today", morning);
    expect(d).toEqual(morning);
    expect(validateOccurredAt({
      occurredAt: d,
      childDateOfBirth: "2026-08-15",
      now: morning,
    }).ok).toBe(true);
  });

  it("yesterday returns local noon of the previous day", () => {
    const d = presetDate("yesterday", now);
    expect(d.getDate()).toBe(5);
    expect(d.getHours()).toBe(12);
  });

  it("custom falls back to today (handled by the caller actually selecting a date)", () => {
    const d = presetDate("custom", now);
    expect(d.getDate()).toBe(6);
  });
});

describe("Timeline ordering semantics", () => {
  function orderByOccurredAtDesc(
    items: { id: string; occurred_at: string }[],
  ): string[] {
    return [...items]
      .sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : -1))
      .map((x) => x.id);
  }

  it("sorts by occurred_at DESC so new memories land in the correct historical position", () => {
    const moments = [
      { id: "today", occurred_at: "2026-09-06T12:00:00Z" },
      { id: "day-1", occurred_at: "2026-08-15T08:00:00Z" },
      { id: "yesterday", occurred_at: "2026-09-05T18:00:00Z" },
      { id: "uploaded-old-from-day-3", occurred_at: "2026-08-17T09:00:00Z" },
    ];
    const ordered = orderByOccurredAtDesc(moments);
    // Chronological newest first, regardless of when they were *uploaded*.
    expect(ordered).toEqual(["today", "yesterday", "uploaded-old-from-day-3", "day-1"]);
  });

  it("a newly uploaded memory from birth appears at the beginning, not the top", () => {
    const existing = [
      { id: "recent", occurred_at: "2026-09-01T00:00:00Z" },
      { id: "mid", occurred_at: "2026-08-20T00:00:00Z" },
    ];
    const newlyUploaded = { id: "birth", occurred_at: "2026-08-15T00:00:00Z" };
    const ordered = orderByOccurredAtDesc([...existing, newlyUploaded]);
    // Birth photo must NOT be first just because uploaded last.
    expect(ordered[0]).toBe("recent");
    expect(ordered[ordered.length - 1]).toBe("birth");
  });
});
