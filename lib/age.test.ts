import { describe, expect, it } from "vitest";
import { formatChildAge, formatChildHeading } from "./age";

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

  it("uses years after two years", () => {
    expect(formatChildAge("2023-09-06", now)).toBe("3 years old");
  });

  it("builds the child heading without storing age", () => {
    expect(formatChildHeading("Ethan", "2026-08-16", now)).toBe("Ethan • 3 weeks old");
  });
});
