import {
  DiscordAPIError,
  RESTJSONErrorCodes,
  type Client,
  type Message,
  type SendableChannels,
} from "discord.js";
import {
  ATTENDING_EMOJI,
  MAYBE_EMOJI,
  RAID_EMOJIS,
  RAID_SIDES,
  type RaidSide,
} from "./constants.js";
import { buildRaidPost, type RaidCounts, type SideCounts } from "./render.js";
import { getRaid, postLocation, type Raid } from "./repository.js";

/** Reads RSF_CHANNEL_ID and HCDF_CHANNEL_ID, failing loudly if misconfigured. */
export function configuredChannelIds(): Record<RaidSide, string> {
  const rsf = process.env.RSF_CHANNEL_ID?.trim();
  const hcdf = process.env.HCDF_CHANNEL_ID?.trim();
  if (!rsf) throw new Error("RSF_CHANNEL_ID is missing.");
  if (!hcdf) throw new Error("HCDF_CHANNEL_ID is missing.");
  if (rsf === hcdf) {
    throw new Error("RSF_CHANNEL_ID and HCDF_CHANNEL_ID must be different.");
  }
  return { rsf, hcdf };
}

export async function fetchSendableChannel(
  client: Client,
  channelId: string,
): Promise<SendableChannels> {
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isSendable()) {
    throw new Error(`Channel ${channelId} is missing or the bot can't send there.`);
  }
  return channel;
}

const GONE_CODES: number[] = [
  RESTJSONErrorCodes.UnknownMessage,
  RESTJSONErrorCodes.UnknownChannel,
  RESTJSONErrorCodes.MissingAccess,
];

/**
 * Fetches one side's raid post fresh from Discord (not the cache, so reaction
 * counts are exact). Returns undefined if the post or channel is gone.
 */
export async function fetchRaidPost(
  client: Client,
  raid: Raid,
  side: RaidSide,
): Promise<Message | undefined> {
  const location = postLocation(raid, side);
  if (!location) return undefined;
  try {
    const channel = await client.channels.fetch(location.channelId);
    if (!channel?.isTextBased()) return undefined;
    return await channel.messages.fetch({ message: location.messageId, force: true });
  } catch (error) {
    if (error instanceof DiscordAPIError && GONE_CODES.includes(Number(error.code))) {
      console.warn(`Raid ${raid.raidID}: ${side} post is gone (${error.message}).`);
      return undefined;
    }
    throw error;
  }
}

function countReactions(message: Message | undefined): SideCounts {
  const count = (emoji: string) => {
    const reaction = message?.reactions.cache.find((r) => r.emoji.name === emoji);
    if (!reaction) return 0;
    // The bot adds each emoji itself; don't count that.
    return Math.max(0, reaction.count - (reaction.me ? 1 : 0));
  };
  return { attending: count(ATTENDING_EMOJI), maybe: count(MAYBE_EMOJI) };
}

/** Re-renders both posts of a raid from its database row and live reactions. */
export async function refreshRaidPosts(
  client: Client,
  raid: Raid,
): Promise<RaidCounts> {
  const [rsfPost, hcdfPost] = await Promise.all(
    RAID_SIDES.map((side) => fetchRaidPost(client, raid, side)),
  );
  const counts: RaidCounts = {
    rsf: countReactions(rsfPost),
    hcdf: countReactions(hcdfPost),
  };

  await Promise.all(
    RAID_SIDES.map(async (side, index) => {
      const post = index === 0 ? rsfPost : hcdfPost;
      if (!post) return;
      await post.edit({
        components: [buildRaidPost(raid, side, counts)],
        allowedMentions: { parse: [] },
      });
    }),
  );
  return counts;
}

// One refresh per raid at a time, and at most one waiting behind it. A burst
// of reactions collapses into a single extra refresh, and since each refresh
// reads the database and Discord when it starts, the last one is always
// up to date.
const running = new Map<string, Promise<RaidCounts | undefined>>();
const waiting = new Map<string, Promise<RaidCounts | undefined>>();

export function queueRefresh(
  client: Client,
  raidId: string,
): Promise<RaidCounts | undefined> {
  const alreadyWaiting = waiting.get(raidId);
  if (alreadyWaiting) return alreadyWaiting;

  const previous = running.get(raidId) ?? Promise.resolve(undefined);
  const next: Promise<RaidCounts | undefined> = previous
    .catch(() => undefined)
    .then(async () => {
      waiting.delete(raidId);
      running.set(raidId, next);
      const raid = await getRaid(raidId);
      return raid ? refreshRaidPosts(client, raid) : undefined;
    })
    .finally(() => {
      if (running.get(raidId) === next) running.delete(raidId);
    });

  waiting.set(raidId, next);
  return next;
}

/** Everyone (not bots) who reacted ✅ or ⏳ on a post. */
async function signedUpUserIds(message: Message): Promise<string[]> {
  const ids = new Set<string>();
  for (const emoji of RAID_EMOJIS) {
    const reaction = message.reactions.cache.find((r) => r.emoji.name === emoji);
    if (!reaction) continue;
    let after: string | undefined;
    // Reaction users come back 100 at a time.
    for (;;) {
      const page = await reaction.users.fetch(after ? { limit: 100, after } : { limit: 100 });
      for (const user of page.values()) if (!user.bot) ids.add(user.id);
      if (page.size < 100) break;
      after = page.lastKey();
    }
  }
  return [...ids];
}

const MENTIONS_PER_MESSAGE = 50;

/**
 * Posts `text` as a reply to each side's raid post and pings everyone who
 * signed up on that side (plus `extraUserIds`, e.g. the host).
 */
export async function notifySignedUp(
  client: Client,
  raid: Raid,
  text: string,
  extraUserIds: string[] = [],
): Promise<void> {
  await Promise.all(
    RAID_SIDES.map(async (side) => {
      const post = await fetchRaidPost(client, raid, side);
      if (!post) return;
      const userIds = [...new Set([...extraUserIds, ...(await signedUpUserIds(post))])];

      const chunks: string[][] = [];
      for (let i = 0; i < userIds.length; i += MENTIONS_PER_MESSAGE) {
        chunks.push(userIds.slice(i, i + MENTIONS_PER_MESSAGE));
      }
      if (chunks.length === 0) chunks.push([]);

      for (const [index, chunk] of chunks.entries()) {
        const mentions = chunk.map((id) => `<@${id}>`).join(" ");
        const content = index === 0 ? [text, mentions].filter(Boolean).join("\n") : mentions;
        await post.reply({
          content,
          allowedMentions: { users: chunk, repliedUser: false },
        });
      }
    }),
  );
}
