// Turns what a mod types ("20:00", "tomorrow 8pm", "2026-12-10 20:00",
// "in 2h", a UNIX timestamp or a pasted <t:...> tag) into a UNIX timestamp.

export type ParseResult =
  | { ok: true; unix: number }
  | { ok: false; error: string };

export const TIME_FORMATS_HELP =
  "Try `20:00`, `8:30pm`, `tomorrow 20:00`, `2026-12-10 20:00`, `in 2h30m`, a UNIX timestamp, or a pasted `<t:…>` tag.";

const MAX_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

const UNIX_SECONDS = /^\d{9,11}$/;
const UNIX_MILLIS = /^\d{12,14}$/;
const DISCORD_TAG = /^<t:(\d+)(?::[tTdDfFR])?>$/;
const RELATIVE =
  /^in\s+(?:(\d+)\s*d(?:ays?)?\s*)?(?:(\d+)\s*h(?:ours?|rs?)?\s*)?(?:(\d+)\s*m(?:ins?|inutes?)?\s*)?$/i;
const WALL_CLOCK =
  /^(?:(today|tomorrow)|(\d{4})-(\d{1,2})-(\d{1,2}))?[\sT]*(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i;

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function parseRaidTime(
  input: string,
  timeZone: string,
  now: number = Date.now(),
): ParseResult {
  const text = input.trim();
  const unix = toUnix(text, timeZone, now);
  if (unix === undefined) {
    return { ok: false, error: `I couldn't read \`${text}\` as a time. ${TIME_FORMATS_HELP}` };
  }
  if (unix * 1000 <= now) {
    return { ok: false, error: `<t:${unix}:F> is in the past.` };
  }
  if (unix * 1000 - now > MAX_AHEAD_MS) {
    return { ok: false, error: `<t:${unix}:F> is more than a year away. Is that a typo?` };
  }
  return { ok: true, unix };
}

function toUnix(text: string, timeZone: string, now: number): number | undefined {
  if (UNIX_SECONDS.test(text)) return Number(text);
  if (UNIX_MILLIS.test(text)) return Math.floor(Number(text) / 1000);

  const tag = DISCORD_TAG.exec(text);
  if (tag) return Number(tag[1]);

  const relative = RELATIVE.exec(text);
  if (relative) {
    const [, days, hours, minutes] = relative;
    if (days === undefined && hours === undefined && minutes === undefined) {
      return undefined;
    }
    const totalMinutes =
      Number(days ?? 0) * 1440 + Number(hours ?? 0) * 60 + Number(minutes ?? 0);
    if (totalMinutes === 0) return undefined;
    return Math.floor(now / 1000) + totalMinutes * 60;
  }

  const wall = WALL_CLOCK.exec(text);
  if (wall) return parseWallClock(wall, timeZone, now);

  return undefined;
}

function parseWallClock(
  match: RegExpExecArray,
  timeZone: string,
  now: number,
): number | undefined {
  const [, dayWord, yearText, monthText, dayText, hourText, minuteText, meridiem] =
    match;

  let hour = Number(hourText);
  const minute = Number(minuteText ?? 0);
  if (meridiem) {
    if (hour < 1 || hour > 12) return undefined;
    hour = (hour % 12) + (meridiem.toLowerCase() === "pm" ? 12 : 0);
  }
  if (hour > 23 || minute > 59) return undefined;

  let year: number;
  let month: number;
  let day: number;
  const explicitDate = yearText !== undefined;

  if (explicitDate) {
    year = Number(yearText);
    month = Number(monthText);
    day = Number(dayText);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return undefined;
    }
  } else {
    const today = zonedParts(now, timeZone);
    const offsetDays = dayWord?.toLowerCase() === "tomorrow" ? 1 : 0;
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + offsetDays));
    year = date.getUTCFullYear();
    month = date.getUTCMonth() + 1;
    day = date.getUTCDate();
  }

  let ms = zonedTimeToUtc(year, month, day, hour, minute, timeZone);

  // A bare time that already passed today ("20:00" typed at 21:00) means
  // tomorrow. An explicit "today" or date is left alone so it errors instead.
  if (!explicitDate && dayWord === undefined && ms <= now) {
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    ms = zonedTimeToUtc(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate(),
      hour,
      minute,
      timeZone,
    );
  }

  return Math.floor(ms / 1000);
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(timestamp: number, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  const parts: Record<string, number> = {};
  for (const part of formatter.formatToParts(new Date(timestamp))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 0,
    day: parts.day ?? 0,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
  };
}

/** How far `timeZone` is ahead of UTC at `timestamp`, in milliseconds. */
function zoneOffset(timestamp: number, timeZone: string): number {
  const p = zonedParts(timestamp, timeZone);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallAsUtc - Math.floor(timestamp / 1000) * 1000;
}

/** The UTC instant at which the clock in `timeZone` shows the given time. */
function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const first = wallAsUtc - zoneOffset(wallAsUtc, timeZone);
  // Re-check at the result in case a DST change sits between the two.
  const second = wallAsUtc - zoneOffset(first, timeZone);
  return second;
}
