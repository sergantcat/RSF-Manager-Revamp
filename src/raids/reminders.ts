import type { Client } from "discord.js";
import { notifySignedUp } from "./posts.js";
import { claimDueReminders, raidUnix } from "./repository.js";

const CHECK_EVERY_MS = 30_000;
// If the bot was down when a reminder was due, still send it as long as the
// raid started less than this long ago.
const GRACE_MS = 5 * 60_000;

/** Minutes before a raid to ping sign-ups. RAID_REMINDER_MINUTES=0 turns it off. */
export function reminderWindowMs(): number {
  const raw = process.env.RAID_REMINDER_MINUTES?.trim();
  const minutes = raw ? Number(raw) : 15;
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new Error(`RAID_REMINDER_MINUTES must be a number of minutes (got "${raw}").`);
  }
  return minutes * 60_000;
}

/**
 * True if a raid at `unix` is already inside the reminder window, in which
 * case no reminder is sent: the post (or change notice) itself is the heads-up.
 */
export function isWithinReminderWindow(unix: number, now: number = Date.now()): boolean {
  return unix * 1000 - now <= reminderWindowMs();
}

/** Starts the reminder loop and returns a function that stops it. */
export function startReminderLoop(client: Client): () => void {
  const windowMs = reminderWindowMs();
  if (windowMs === 0) {
    console.log("Raid reminders are off (RAID_REMINDER_MINUTES=0).");
    return () => {};
  }

  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const due = await claimDueReminders(Date.now(), windowMs, GRACE_MS);
      for (const raid of due) {
        const time = raidUnix(raid);
        try {
          await notifySignedUp(
            client,
            raid,
            `⏰ **Raid starts <t:${time}:R>** (<t:${time}:t>). Get ready!`,
            [raid.raid_host],
          );
        } catch (error) {
          console.error(`Failed to send reminder for raid ${raid.raidID}:`, error);
        }
      }
    } finally {
      busy = false;
    }
  };

  const run = () =>
    void tick().catch((error: unknown) => console.error("Raid reminder check failed:", error));
  const timer = setInterval(run, CHECK_EVERY_MS);
  run();
  return () => clearInterval(timer);
}
