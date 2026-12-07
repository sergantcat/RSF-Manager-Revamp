import {
  DiscordAPIError,
  Events,
  RESTJSONErrorCodes,
  Routes,
  type Client,
  type MessageReaction,
  type PartialMessageReaction,
  type PartialUser,
  type User,
} from "discord.js";
import {
  ACTIVE_STATUSES,
  ATTENDING_EMOJI,
  MAYBE_EMOJI,
  isRaidEmoji,
} from "../raids/constants.js";
import { queueRefresh } from "../raids/posts.js";
import { getRaidByMessageId } from "../raids/repository.js";

type Reaction = MessageReaction | PartialMessageReaction;
type ReactingUser = User | PartialUser;

let warnedMissingPermission = false;

export default {
  name: Events.ClientReady,
  once: true,
  execute: (client: Client<true>) => {
    const listen = (added: boolean) => (reaction: Reaction, user: ReactingUser) => {
      if (user.bot) return;
      void onReaction(client, reaction, user, added).catch((error: unknown) =>
        console.error("Failed to handle raid reaction:", error),
      );
    };

    client.on(Events.MessageReactionAdd, listen(true));
    client.on(Events.MessageReactionRemove, listen(false));
  },
};

async function onReaction(
  client: Client<true>,
  reaction: Reaction,
  user: ReactingUser,
  added: boolean,
): Promise<void> {
  if (!isRaidEmoji(reaction.emoji.name)) return;

  const raid = await getRaidByMessageId(reaction.message.id);
  if (!raid || !ACTIVE_STATUSES.includes(raid.status)) return;

  if (added) {
    await clearOtherChoice(client, reaction, user);
  }
  await queueRefresh(client, raid.raidID);
}

/**
 * Attending and maybe are exclusive: picking one removes the other. Removing
 * it fires messageReactionRemove, which recounts. Needs Manage Messages.
 */
async function clearOtherChoice(
  client: Client<true>,
  reaction: Reaction,
  user: ReactingUser,
): Promise<void> {
  const other = reaction.emoji.name === ATTENDING_EMOJI ? MAYBE_EMOJI : ATTENDING_EMOJI;
  // Use the API directly: the message may be a partial whose reactions aren't
  // cached. Removing a reaction the user doesn't have is a harmless no-op.
  try {
    await client.rest.delete(
      Routes.channelMessageUserReaction(
        reaction.message.channelId,
        reaction.message.id,
        encodeURIComponent(other),
        user.id,
      ),
    );
  } catch (error) {
    // The other emoji was removed from the post entirely: nothing to clear.
    if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownEmoji) {
      return;
    }
    if (
      error instanceof DiscordAPIError &&
      error.code === RESTJSONErrorCodes.MissingPermissions
    ) {
      if (!warnedMissingPermission) {
        warnedMissingPermission = true;
        console.warn(
          "The bot needs Manage Messages in the raid channels to stop people picking both ✅ and ⏳.",
        );
      }
      return;
    }
    throw error;
  }
}
