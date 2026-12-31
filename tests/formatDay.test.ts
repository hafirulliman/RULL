import { describe, expect, it } from "vitest";
import { formatDay, formatDayShort } from "../src/lib/dates";

describe("formatDay", () => {
  const now = new Date(2026, 11, 31, 12);
  it("shows date and weekday, also for today and yesterday", () => {
    expect(formatDay("2026-12-31", now)).toBe("31 December, Thursday");
    expect(formatDay("2026-12-30", now)).toBe("30 December, Wednesday");
  });
  it("adds the year for another year", () => {
    expect(formatDay("2025-12-31", now)).toBe("31 December 2025, Wednesday");
  });
  it("has a short form for rows", () => {
    expect(formatDayShort("2026-12-31", now)).toMatch(/Thu.*31 Dec/);
  });
});
