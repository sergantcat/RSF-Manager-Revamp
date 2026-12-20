import { describe, expect, test } from "bun:test";
import { isValidTimeZone, parseRaidTime } from "./time.js";

// Fixed "now": Wed 2026-12-02 18:00:00 UTC (19:00 in Berlin, 13:00 in New York).
const NOW = Date.UTC(2026, 11, 2, 18, 0, 0);
const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function ok(input: string, timeZone = "UTC"): number {
  const result = parseRaidTime(input, timeZone, NOW);
  if (!result.ok) throw new Error(`expected ${input} to parse: ${result.error}`);
  return result.unix;
}

function err(input: string, timeZone = "UTC"): string {
  const result = parseRaidTime(input, timeZone, NOW);
  if (result.ok) throw new Error(`expected ${input} to fail, got ${result.unix}`);
  return result.error;
}

describe("parseRaidTime", () => {
  test("UNIX seconds, milliseconds and Discord tags", () => {
    expect(ok("1797000000")).toBe(1797000000);
    expect(ok("1797000000123")).toBe(1797000000);
    expect(ok("<t:1797000000:F>")).toBe(1797000000);
    expect(ok("<t:1797000000>")).toBe(1797000000);
  });

  test("relative times", () => {
    const now = NOW / 1000;
    expect(ok("in 2h")).toBe(now + 7200);
    expect(ok("in 45m")).toBe(now + 2700);
    expect(ok("in 1h30m")).toBe(now + 5400);
    expect(ok("in 1d 2h")).toBe(now + 93600);
    expect(ok("IN 2 hours")).toBe(now + 7200);
    err("in");
    err("in 0m");
  });

  test("bare times are today, or tomorrow if already passed", () => {
    expect(ok("20:00")).toBe(at("2026-12-02T20:00:00Z"));
    expect(ok("17:00")).toBe(at("2026-12-03T17:00:00Z"));
    expect(ok("8pm")).toBe(at("2026-12-02T20:00:00Z"));
    expect(ok("8:30 PM")).toBe(at("2026-12-02T20:30:00Z"));
    expect(ok("12am")).toBe(at("2026-12-03T00:00:00Z"));
  });

  test("today / tomorrow / dates", () => {
    expect(ok("tomorrow 20:00")).toBe(at("2026-12-03T20:00:00Z"));
    expect(ok("tomorrow at 8pm")).toBe(at("2026-12-03T20:00:00Z"));
    expect(ok("2026-12-10 20:00")).toBe(at("2026-12-10T20:00:00Z"));
    expect(ok("2026-12-10T20:00")).toBe(at("2026-12-10T20:00:00Z"));
    expect(err("today 17:00")).toContain("in the past");
  });

  test("uses the given timezone", () => {
    expect(ok("20:00", "Europe/Berlin")).toBe(at("2026-12-02T19:00:00Z"));
    expect(ok("2026-12-10 20:00", "America/New_York")).toBe(at("2026-12-11T01:00:00Z"));
    // Summer time: Berlin is UTC+2 in July.
    expect(ok("2027-07-01 20:00", "Europe/Berlin")).toBe(at("2027-07-01T18:00:00Z"));
    // "Today" is decided in the timezone: it's already Dec 3 in Tokyo.
    expect(ok("today 10:00", "Asia/Tokyo")).toBe(at("2026-12-03T01:00:00Z"));
  });

  test("rejects nonsense, past and far-future times", () => {
    expect(err("next friday")).toContain("couldn't read");
    expect(err("25:00")).toContain("couldn't read");
    expect(err("13pm")).toContain("couldn't read");
    expect(err("2026-02-30 20:00")).toContain("couldn't read");
    expect(err("1700000000")).toContain("in the past");
    expect(err("2028-12-10 20:00")).toContain("more than a year");
  });
});

test("isValidTimeZone", () => {
  expect(isValidTimeZone("Europe/Berlin")).toBe(true);
  expect(isValidTimeZone("UTC")).toBe(true);
  expect(isValidTimeZone("Mars/Olympus")).toBe(false);
});
