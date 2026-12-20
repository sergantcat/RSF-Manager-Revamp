import path from "node:path";
import {
  ChatInputCommandInteraction,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  REST,
  Routes,
  Partials,
} from "discord.js";
import { db } from "./db.js";
import { onShutdown, shutdown } from "./lifecycle.js";
import { loadCommands, loadEvents } from "./loader.js";
import { startReminderLoop } from "./raids/reminders.js";

// Bun loads .env automatically, so there's no dotenv import here.
const token = process.env.DISCORD_TOKEN?.trim();
const clientId = process.env.DISCORD_CLIENT_ID?.trim();
const guildId = process.env.DISCORD_GUILD_ID?.trim();

if (!token) {
  throw new Error("DISCORD_TOKEN is missing. Add it to the .env file.");
}

if (!clientId) {
  throw new Error("DISCORD_CLIENT_ID is missing. Add it to the .env file.");
}

process.on("unhandledRejection", (error) => {
  console.error("Unhandled promise rejection:", error);
});
process.on("uncaughtException", (error) => {
  console.error("Uncaught exception, shutting down:", error);
  void shutdown(1);
});
process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));

onShutdown(() => db.destroy());

const [, migrations] = await db.migrate.latest();
console.log(
  migrations.length > 0
    ? `Applied database migrations: ${migrations.join(", ")}`
    : "Database is up to date.",
);

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessageReactions],
  partials: [
    Partials.Channel,
    Partials.Message,
    Partials.Reaction,
    Partials.User,
  ],
});
onShutdown(() => client.destroy());

// Without an "error" listener, a gateway error would crash the process.
client.on(Events.Error, (error) => console.error("Discord client error:", error));
client.on(Events.Warn, (message) => console.warn("Discord client warning:", message));

// Relative to this file, so the bot starts the same from any folder.
const commands = await loadCommands(path.join(import.meta.dirname, "commands"));
const events = await loadEvents(path.join(import.meta.dirname, "events"));

for (const event of events) {
  if (event.once) {
    client.once(event.name, (...args) => event.execute(...args));
  } else {
    client.on(event.name, (...args) => event.execute(...args));
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Ready! Logged in as ${readyClient.user.tag}`);

  const stopReminders = startReminderLoop(readyClient);
  onShutdown(stopReminders);

  const rest = new REST({ version: "10" }).setToken(token);
  const commandData = [...commands.values()].map((command) =>
    command.data.toJSON(),
  );

  try {
    if (guildId) {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
        body: commandData,
      });
      console.log(`Registered ${commandData.length} guild command(s).`);
    } else {
      await rest.put(Routes.applicationCommands(clientId), {
        body: commandData,
      });
      console.log(`Registered ${commandData.length} global command(s).`);
    }
  } catch (error) {
    console.error("Failed to register slash commands:", error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isAutocomplete()) {
    const command = commands.get(interaction.commandName);

    try {
      if (command?.autocomplete) {
        await command.autocomplete(interaction);
      } else {
        await interaction.respond([]);
      }
    } catch (error) {
      console.error(
        `Error handling autocomplete for /${interaction.commandName}:`,
        error,
      );
      if (!interaction.responded) {
        await interaction.respond([]).catch(() => undefined);
      }
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const command = commands.get(interaction.commandName);
  if (!command) {
    await interaction
      .reply({ content: "Unknown command.", flags: MessageFlags.Ephemeral })
      .catch(() => undefined);
    return;
  }

  try {
    await command.execute(interaction as ChatInputCommandInteraction);
  } catch (error) {
    console.error(`Error executing /${interaction.commandName}:`, error);

    const content = "There was an error while executing this command.";
    // Telling the user can fail too (e.g. the interaction expired). Log that
    // instead of letting it crash the bot.
    try {
      if (interaction.deferred && !interaction.replied) {
        await interaction.editReply({ content, components: [] });
      } else if (interaction.replied) {
        await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
      } else {
        await interaction.reply({ content, flags: MessageFlags.Ephemeral });
      }
    } catch (replyError) {
      console.error("Couldn't send the error message to the user:", replyError);
    }
  }
});

await client.login(token);
