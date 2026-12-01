import {
  Client,
  EmbedBuilder,
  Events,
  Message,
  MessageReaction,
  PartialUser,
  PartialMessageReaction,
  User,
} from "discord.js";

const checkmark = "✅";
const displayLimit = 10;
const raidIdPattern =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const tallyTitles = new Set(["Raid Reactions", "## Raid Reactions"]);

interface RaidTracking {
  raidId: string;
  rsfMain: Message;
  hcdfMain: Message;
  rsfTally: Message;
  hcdfTally: Message;
}

const trackingByRaidId = new Map<string, RaidTracking>();
const trackingInProgress = new Map<string, Promise<RaidTracking>>();

export default {
  name: Events.ClientReady,
  once: true,
  execute: (client: Client<true>) => {
    const handleChange = (
      reaction: MessageReaction | PartialMessageReaction,
      user: User | PartialUser,
    ) => {
      if (user.bot) return;
      void handleReactionChange(client, reaction).catch((error: unknown) =>
        console.error("Failed to update raid reaction counts:", error),
      );
    };

    client.on("messageReactionAdd", handleChange);
    client.on("messageReactionRemove", handleChange);
  },
};

async function handleReactionChange(
  client: Client<true>,
  reaction: MessageReaction | PartialMessageReaction,
): Promise<void> {
  if (reaction.emoji.name !== checkmark) return;

  const resolvedReaction = reaction.partial
    ? await reaction.fetch()
    : reaction;
  const message = resolvedReaction.message.partial
    ? await resolvedReaction.message.fetch()
    : resolvedReaction.message;
  if (message.author.id !== client.user.id) return;

  const rsfChannelId = process.env.RSF_CHANNEL_ID?.trim();
  const hcdfChannelId = process.env.HCDF_CHANNEL_ID?.trim();

  if (
    !rsfChannelId ||
    !hcdfChannelId ||
    ![rsfChannelId, hcdfChannelId].includes(message.channelId)
  ) {
    return;
  }

  const raidId = getRaidId(message);

  if (!raidId) return;

  const tracking = await getRaidTracking(client, message, raidId);
  await updateTallyMessages(tracking);
}

async function getRaidTracking(
  client: Client<true>,
  sourceMessage: Message,
  raidId: string,
): Promise<RaidTracking> {
  const existing = trackingByRaidId.get(raidId);
  if (existing) return existing;

  const pending = trackingInProgress.get(raidId);
  if (pending) return pending;

  const creation = createRaidTracking(client, sourceMessage, raidId);
  trackingInProgress.set(raidId, creation);

  try {
    const tracking = await creation;
    trackingByRaidId.set(raidId, tracking);
    return tracking;
  } finally {
    trackingInProgress.delete(raidId);
  }
}

async function createRaidTracking(
  client: Client<true>,
  sourceMessage: Message,
  raidId: string,
): Promise<RaidTracking> {
  const rsfChannelId = process.env.RSF_CHANNEL_ID?.trim();
  const hcdfChannelId = process.env.HCDF_CHANNEL_ID?.trim();

  if (!rsfChannelId || !hcdfChannelId) {
    throw new Error("RSF_CHANNEL_ID and HCDF_CHANNEL_ID must be configured.");
  }
  if (rsfChannelId === hcdfChannelId) {
    throw new Error("RSF_CHANNEL_ID and HCDF_CHANNEL_ID must be different.");
  }
  if (![rsfChannelId, hcdfChannelId].includes(sourceMessage.channelId)) {
    throw new Error("Reaction message is not in either configured raid channel.");
  }

  const [rsfChannel, hcdfChannel] = await Promise.all([
    fetchSendableChannel(client, rsfChannelId),
    fetchSendableChannel(client, hcdfChannelId),
  ]);
  const [rsfMessages, hcdfMessages] = await Promise.all([
    rsfChannel.messages.fetch({ limit: 100 }),
    hcdfChannel.messages.fetch({ limit: 100 }),
  ]);
  const rsfMain =
    sourceMessage.channelId === rsfChannelId
      ? sourceMessage
      : findMainMessage(rsfMessages, raidId, client.user.id);
  const hcdfMain =
    sourceMessage.channelId === hcdfChannelId
      ? sourceMessage
      : findMainMessage(hcdfMessages, raidId, client.user.id);

  if (!rsfMain || !hcdfMain) {
    throw new Error(`Could not find both main raid posts for raid ${raidId}.`);
  }

  const rsfTally = findTallyMessage(rsfMessages, raidId);
  const hcdfTally = findTallyMessage(hcdfMessages, raidId);

  if (!rsfTally || !hcdfTally) {
    throw new Error(
      `Could not find existing reaction embeds for raid ${raidId}.`,
    );
  }

  return {
    raidId,
    rsfMain,
    hcdfMain,
    rsfTally,
    hcdfTally,
  };
}

async function fetchSendableChannel(client: Client<true>, channelId: string) {
  const channel = await client.channels.fetch(channelId);

  if (!channel?.isTextBased() || !channel.isSendable()) {
    throw new Error(`Configured raid channel ${channelId} is not sendable.`);
  }

  return channel;
}

function findMainMessage(
  messages: Map<string, Message>,
  raidId: string,
  botUserId: string,
): Message | undefined {
  return Array.from(messages.values()).find(
    (message) =>
      message.author.id === botUserId &&
      message.components.length > 0 &&
      getRaidId(message) === raidId,
  );
}

function findTallyMessage(
  messages: Map<string, Message>,
  raidId: string,
): Message | undefined {
  return Array.from(messages.values()).find((message) =>
    message.embeds.some(
      (embed) =>
        embed.title !== null &&
        tallyTitles.has(embed.title) &&
        embed.footer?.text.includes(`Raid ID: ${raidId}`) &&
        embed.fields.some((field) => field.name === "RSF_Reactions") &&
        embed.fields.some((field) => field.name === "HCDF_Reactions"),
    ),
  );
}

function getRaidId(message: Message): string | undefined {
  const serializedComponents = JSON.stringify(
    message.components.map((component) => component.toJSON()),
  );
  return serializedComponents.match(raidIdPattern)?.[0];
}

async function updateTallyMessages(tracking: RaidTracking): Promise<void> {
  const [rsfCount, hcdfCount] = await Promise.all([
    countHumanCheckmarks(tracking.rsfMain),
    countHumanCheckmarks(tracking.hcdfMain),
  ]);

  await Promise.all([
    tracking.rsfTally.edit({
      embeds: [
        updateTallyEmbed(tracking.rsfTally, rsfCount, hcdfCount),
      ],
    }),
    tracking.hcdfTally.edit({
      embeds: [
        updateTallyEmbed(tracking.hcdfTally, rsfCount, hcdfCount),
      ],
    }),
  ]);
}

function updateTallyEmbed(
  tallyMessage: Message,
  rsfCount: number,
  hcdfCount: number,
): EmbedBuilder {
  const embed = tallyMessage.embeds.find(
    (candidate) =>
      candidate.title !== null &&
      tallyTitles.has(candidate.title) &&
      candidate.fields.some((field) => field.name === "RSF_Reactions") &&
      candidate.fields.some((field) => field.name === "HCDF_Reactions"),
  );

  if (!embed) {
    throw new Error(`Reaction embed not found on message ${tallyMessage.id}.`);
  }

  return EmbedBuilder.from(embed).setFields(
    { name: "RSF_Reactions", value: `✅ Reactions ${rsfCount}` },
    { name: "HCDF_Reactions", value: `✅ Reactions ${hcdfCount}` },
  );
}

async function countHumanCheckmarks(message: Message): Promise<number> {
  const checkmarkReaction = message.reactions.cache.find(
    (cachedReaction) => cachedReaction.emoji.name === checkmark,
  );
  if (!checkmarkReaction) return 0;

  const users = await checkmarkReaction.users.fetch({ limit: 100 });
  return Math.min(
    users.filter((reactingUser) => !reactingUser.bot).size,
    displayLimit,
  );
}