import { Colors } from "discord.js";

export const ATTENDING_EMOJI = "✅";
export const MAYBE_EMOJI = "⏳";
export const RAID_EMOJIS = [ATTENDING_EMOJI, MAYBE_EMOJI] as const;

/** Sign-ups needed before a raid should go ahead (shown on the post). */
export const MIN_SIGNUPS = 3;

export const RAID_STATUSES = [
  "scheduled",
  "started",
  "concluded",
  "cancelled",
] as const;
export type RaidStatus = (typeof RAID_STATUSES)[number];

/** Statuses whose posts still track reactions. */
export const ACTIVE_STATUSES: readonly RaidStatus[] = ["scheduled", "started"];

export const RAID_SIDES = ["rsf", "hcdf"] as const;
export type RaidSide = (typeof RAID_SIDES)[number];

export const SIDE_LABEL: Record<RaidSide, string> = {
  rsf: "RSF",
  hcdf: "HCDF",
};

export const COLORS = {
  rsf: Colors.Red,
  hcdf: Colors.DarkBlue,
  started: Colors.Green,
  concluded: Colors.Greyple,
  cancelled: Colors.DarkButNotBlack,
  success: Colors.Green,
  error: Colors.Red,
  info: Colors.Blurple,
} as const;

export function isRaidEmoji(name: string | null): name is (typeof RAID_EMOJIS)[number] {
  return name !== null && (RAID_EMOJIS as readonly string[]).includes(name);
}
