import { randomUUID } from "node:crypto";
import {
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
  type Message,
} from "discord.js";
import { db } from "../db.js";
import {
  COLORS,
  MIN_SIGNUPS,
  RAID_EMOJIS,
  RAID_SIDES,
  SIDE_LABEL,
  type RaidStatus,
} from "./constants.js";
import {
  configuredChannelIds,
  fetchRaidPost,
  fetchSendableChannel,
  notifySignedUp,
  queueRefresh,
} from "./posts.js";
import { isWithinReminderWindow } from "./reminders.js";
import { buildConclusionPost, buildRaidPost, EMPTY_COUNTS, panel } from "./render.js";
import {
  deleteRaid,
  getRaid,
  insertRaid,
  raidUnix,
  updateRaid,
  type Raid,
} from "./repository.js";
import { isValidTimeZone, parseRaidTime } from "./time.js";

const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

export function defaultTimeZone(): string {
  return process.env.RAID_TIMEZONE?.trim() || "UTC";
}

/** Replies (or edits the deferred reply) with an ephemeral panel. */
async function respond(
  interaction: ChatInputCommandInteraction,
  title: string,
  body: string,
  color: number,
): Promise<void> {
  const components = [panel(title, body, color)];
  if (interaction.deferred || interaction.replied) {
    await interaction.editReply({ components, flags: MessageFlags.IsComponentsV2 });
  } else {
    await interaction.reply({
      components,
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
  }
}

const fail = (interaction: ChatInputCommandInteraction, body: string) =>
  respond(interaction, "Couldn't do that", body, COLORS.error);

/** Reads the `when` and `timezone` options; replies with the problem if invalid. */
async function readTime(interaction: ChatInputCommandInteraction): Promise<number | undefined> {
  const timeZone = interaction.options.getString("timezone")?.trim() || defaultTimeZone();
  if (!isValidTimeZone(timeZone)) {
    await fail(interaction, `\`${timeZone}\` isn't a timezone I know. Pick one from the list.`);
    return undefined;
  }
  const parsed = parseRaidTime(interaction.options.getString("when", true), timeZone);
  if (!parsed.ok) {
    await fail(interaction, parsed.error);
    return undefined;
  }
  return parsed.unix;
}

/**
 * Loads the raid picked in the `raid` option and checks it's in a status the
 * subcommand works on. Replies with the problem and returns undefined if not.
 */
async function loadRaid(
  interaction: ChatInputCommandInteraction,
  allowed: readonly RaidStatus[],
): Promise<Raid | undefined> {
  const raid = await getRaid(interaction.options.getString("raid", true).trim());
  if (!raid) {
    await fail(interaction, "I can't find that raid. Pick one from the list.");
    return undefined;
  }
  if (!allowed.includes(raid.status)) {
    await fail(interaction, `That raid is already **${raid.status}**.`);
    return undefined;
  }
  return raid;
}

function postLinks(raid: Raid, posts: (Message | undefined)[]): string {
  const links = posts
    .map((post, i) => (post ? `[${SIDE_LABEL[RAID_SIDES[i]!]} post](${post.url})` : undefined))
    .filter(Boolean);
  return links.length > 0 ? links.join(" · ") : `Raid ID \`${raid.raidID}\``;
}

export async function scheduleRaid(interaction: ChatInputCommandInteraction): Promise<void> {
  const unix = await readTime(interaction);
  if (unix === undefined) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const channelIds = configuredChannelIds();
  const [rsfChannel, hcdfChannel] = await Promise.all([
    fetchSendableChannel(interaction.client, channelIds.rsf),
    fetchSendableChannel(interaction.client, channelIds.hcdf),
  ]);

  const raid: Raid = {
    raidID: randomUUID(),
    raid_host: interaction.user.id,
    time: new Date(unix * 1000),
    status: "scheduled",
    rsf_channel_id: channelIds.rsf,
    rsf_message_id: null,
    hcdf_channel_id: channelIds.hcdf,
    hcdf_message_id: null,
    note_rsf: interaction.options.getString("notersf")?.trim() || null,
    note_hcdf: interaction.options.getString("notehcdf")?.trim() || null,
    server: null,
    change_reason: null,
    cancel_reason: null,
    conclusion_note: null,
    reminder_sent_at: isWithinReminderWindow(unix) ? new Date() : null,
    started_at: null,
    ended_at: null,
    created_at: new Date(),
  };
  await insertRaid(raid);

  const sent: Message[] = [];
  try {
    const rsfPost = await rsfChannel.send({
      components: [buildRaidPost(raid, "rsf", EMPTY_COUNTS)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    sent.push(rsfPost);
    const hcdfPost = await hcdfChannel.send({
      components: [buildRaidPost(raid, "hcdf", EMPTY_COUNTS)],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    sent.push(hcdfPost);

    raid.rsf_message_id = rsfPost.id;
    raid.hcdf_message_id = hcdfPost.id;
    await db("raids")
      .where({ raidID: raid.raidID })
      .update({ rsf_message_id: rsfPost.id, hcdf_message_id: hcdfPost.id });
  } catch (error) {
    // Don't leave a half-announced raid behind.
    await Promise.allSettled(sent.map((message) => message.delete()));
    await deleteRaid(raid.raidID).catch(() => undefined);
    throw error;
  }

  for (const emoji of RAID_EMOJIS) {
    await Promise.all(sent.map((post) => post.react(emoji)));
  }

  await respond(
    interaction,
    "Raid scheduled",
    `**<t:${unix}:F>** (<t:${unix}:R>)\n${postLinks(raid, sent)}\nIf you can't host it, use \`/raid cancel\`.`,
    COLORS.success,
  );
}

export async function changeRaid(interaction: ChatInputCommandInteraction): Promise<void> {
  const unix = await readTime(interaction);
  if (unix === undefined) return;
  const existing = await loadRaid(interaction, ["scheduled"]);
  if (!existing) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const reason = interaction.options.getString("reason", true).trim();
  const raid = await updateRaid(existing.raidID, ["scheduled"], {
    time: new Date(unix * 1000),
    change_reason: reason,
    reminder_sent_at: isWithinReminderWindow(unix) ? new Date() : null,
  });
  if (!raid) {
    await fail(interaction, "That raid changed while I was working on it. Try again.");
    return;
  }

  await queueRefresh(interaction.client, raid.raidID);
  await notifySignedUp(
    interaction.client,
    raid,
    `🕒 **Raid moved** from <t:${raidUnix(existing)}:F> to **<t:${unix}:F>** (<t:${unix}:R>).\nReason: ${reason}`,
  );

  await respond(
    interaction,
    "Raid moved",
    `Now **<t:${unix}:F>** (<t:${unix}:R>). Everyone who signed up has been pinged.`,
    COLORS.success,
  );
}

export async function cancelRaid(interaction: ChatInputCommandInteraction): Promise<void> {
  const existing = await loadRaid(interaction, ["scheduled"]);
  if (!existing) return;

  const canCancelAny = interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
  if (existing.raid_host !== interaction.user.id && !canCancelAny) {
    await fail(
      interaction,
      `Only the host (<@${existing.raid_host}>) or someone with Manage Server can cancel this raid.`,
    );
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const reason = interaction.options.getString("reason")?.trim() || null;
  const raid = await updateRaid(existing.raidID, ["scheduled"], {
    status: "cancelled",
    cancel_reason: reason,
  });
  if (!raid) {
    await fail(interaction, "That raid changed while I was working on it. Try again.");
    return;
  }

  await queueRefresh(interaction.client, raid.raidID);
  await notifySignedUp(
    interaction.client,
    raid,
    `❌ **The raid at <t:${raidUnix(raid)}:F> has been cancelled.**${reason ? `\nReason: ${reason}` : ""}`,
  );

  await respond(interaction, "Raid cancelled", "Everyone who signed up has been pinged.", COLORS.success);
}

export async function startRaid(interaction: ChatInputCommandInteraction): Promise<void> {
  const existing = await loadRaid(interaction, ["scheduled"]);
  if (!existing) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Counts ✅ on the RSF post only (⏳ doesn't count). Open question: should
  // HCDF sign-ups count towards the minimum too?
  const before = await queueRefresh(interaction.client, existing.raidID);
  const attending = before?.rsf.attending ?? 0;
  if (attending < MIN_SIGNUPS) {
    await fail(
      interaction,
      `Only ${attending} RSF member${attending === 1 ? " has" : "s have"} reacted ✅, and a raid needs at least ${MIN_SIGNUPS}. Wait for more sign-ups, or use \`/raid change\` to move it.`,
    );
    return;
  }

  const server = interaction.options.getString("server", true);
  const raid = await updateRaid(existing.raidID, ["scheduled"], {
    status: "started",
    server,
    started_at: new Date(),
  });
  if (!raid) {
    await fail(interaction, "That raid changed while I was working on it. Try again.");
    return;
  }

  const counts = await queueRefresh(interaction.client, raid.raidID);
  const serverLabel = server === "private" ? "Private" : "Public";
  await notifySignedUp(
    interaction.client,
    raid,
    `🟢 **The raid is starting now** on the **${serverLabel}** server! Host: <@${raid.raid_host}>`,
  );

  const signups = counts
    ? `\nSigned up: RSF ✅ ${counts.rsf.attending} ⏳ ${counts.rsf.maybe} · HCDF ✅ ${counts.hcdf.attending} ⏳ ${counts.hcdf.maybe}`
    : "";
  await respond(
    interaction,
    "Raid started",
    `Everyone who signed up has been pinged.${signups}\nUse \`/raid conclude\` when it's over.`,
    COLORS.success,
  );
}

export async function concludeRaid(interaction: ChatInputCommandInteraction): Promise<void> {
  const existing = await loadRaid(interaction, ["scheduled", "started"]);
  if (!existing) return;

  const picture = interaction.options.getAttachment("picture");
  if (picture && !picture.contentType?.startsWith("image/")) {
    await fail(interaction, "The picture has to be an image (PNG, JPG, GIF or WebP).");
    return;
  }
  if (picture && picture.size > MAX_PICTURE_BYTES) {
    await fail(interaction, "That picture is over 10 MB, too big for me to repost. Try a smaller one.");
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const raid = await updateRaid(existing.raidID, ["scheduled", "started"], {
    status: "concluded",
    conclusion_note: interaction.options.getString("note")?.trim() || null,
    ended_at: new Date(),
  });
  if (!raid) {
    await fail(interaction, "That raid changed while I was working on it. Try again.");
    return;
  }

  const counts = (await queueRefresh(interaction.client, raid.raidID)) ?? EMPTY_COUNTS;

  // Attachment links on interactions expire, so re-upload the picture with
  // each message instead of linking to it.
  const extension = picture?.name.split(".").pop()?.toLowerCase() || "png";
  const imageName = picture ? `raid-team.${extension}` : undefined;

  const posted: string[] = [];
  for (const side of RAID_SIDES) {
    const post = await fetchRaidPost(interaction.client, raid, side);
    if (!post) continue;
    const reply = await post.reply({
        components: [buildConclusionPost(raid, counts, imageName)],
        files: picture && imageName ? [{ attachment: picture.url, name: imageName }] : [],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [], repliedUser: false },
    });
    posted.push(`[${SIDE_LABEL[side]}](${reply.url})`);
  }

  await respond(
    interaction,
    "Raid concluded",
    posted.length > 0
      ? `Posted the wrap-up: ${posted.join(" · ")}`
      : "The raid is marked as concluded, but I couldn't find its posts to reply to.",
    COLORS.success,
  );
}
