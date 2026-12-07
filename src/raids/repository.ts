import { db } from "../db.js";
import type { RaidSide, RaidStatus } from "./constants.js";

export interface Raid {
  raidID: string;
  raid_host: string;
  time: Date;
  status: RaidStatus;
  rsf_channel_id: string | null;
  rsf_message_id: string | null;
  hcdf_channel_id: string | null;
  hcdf_message_id: string | null;
  note_rsf: string | null;
  note_hcdf: string | null;
  server: string | null;
  change_reason: string | null;
  cancel_reason: string | null;
  conclusion_note: string | null;
  reminder_sent_at: Date | null;
  started_at: Date | null;
  ended_at: Date | null;
  created_at: Date | null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const raids = () => db<Raid>("raids");

export function isRaidId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function raidUnix(raid: Pick<Raid, "time">): number {
  return Math.floor(new Date(raid.time).getTime() / 1000);
}

export function postLocation(
  raid: Raid,
  side: RaidSide,
): { channelId: string; messageId: string } | undefined {
  const channelId = side === "rsf" ? raid.rsf_channel_id : raid.hcdf_channel_id;
  const messageId = side === "rsf" ? raid.rsf_message_id : raid.hcdf_message_id;
  return channelId && messageId ? { channelId, messageId } : undefined;
}

export async function getRaid(raidId: string): Promise<Raid | undefined> {
  // Postgres rejects malformed UUIDs with an error, so filter them first.
  if (!isRaidId(raidId)) return undefined;
  return raids().where({ raidID: raidId }).first();
}

export async function getRaidByMessageId(
  messageId: string,
): Promise<Raid | undefined> {
  return raids()
    .where({ rsf_message_id: messageId })
    .orWhere({ hcdf_message_id: messageId })
    .first();
}

export async function insertRaid(raid: Partial<Raid>): Promise<void> {
  await raids().insert(raid);
}

export async function deleteRaid(raidId: string): Promise<void> {
  await raids().where({ raidID: raidId }).delete();
}

/**
 * Updates a raid only if it is currently in one of `fromStatuses`, so two
 * mods can't, say, start and cancel the same raid at once. Returns the
 * updated row, or undefined if the raid wasn't in an allowed status.
 */
export async function updateRaid(
  raidId: string,
  fromStatuses: readonly RaidStatus[],
  changes: Partial<Raid>,
): Promise<Raid | undefined> {
  if (!isRaidId(raidId)) return undefined;
  const rows: Raid[] = await raids()
    .where({ raidID: raidId })
    .whereIn("status", fromStatuses)
    .update(changes)
    .returning("*");
  return rows[0];
}

export async function listRaids(options: {
  statuses: readonly RaidStatus[];
  hostId?: string;
}): Promise<Raid[]> {
  const query = raids()
    .whereIn("status", options.statuses)
    .orderBy("time", "asc")
    .limit(100);
  if (options.hostId) query.andWhere({ raid_host: options.hostId });
  return query;
}

/**
 * Marks every raid whose reminder is due as reminded and returns them. Doing
 * both in one statement means a reminder is never sent twice.
 */
export async function claimDueReminders(
  now: number,
  windowMs: number,
  graceMs: number,
): Promise<Raid[]> {
  return raids()
    .where({ status: "scheduled" })
    .whereNull("reminder_sent_at")
    .whereNotNull("rsf_message_id")
    .where("time", "<=", new Date(now + windowMs))
    .where("time", ">", new Date(now - graceMs))
    .update({ reminder_sent_at: new Date(now) })
    .returning("*");
}
