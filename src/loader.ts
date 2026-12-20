import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  ClientEvents,
  SlashCommandBuilder,
  SlashCommandSubcommandsOnlyBuilder,
} from 'discord.js';

export interface Command {
  data:
    | SlashCommandBuilder
    | SlashCommandSubcommandsOnlyBuilder
    | Omit<SlashCommandBuilder, 'addSubcommand' | 'addSubcommandGroup'>;
  execute: (interaction: ChatInputCommandInteraction) => Promise<void> | void;
  autocomplete?: (interaction: AutocompleteInteraction) => Promise<void> | void;
}

export interface BotEvent<K extends keyof ClientEvents = keyof ClientEvents> {
  name: K;
  once?: boolean;
  execute: (...args: ClientEvents[K]) => Promise<void> | void;
}


export function findFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];

  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return findFiles(fullPath);

    const isValidScript =
      (entry.name.endsWith('.ts') || entry.name.endsWith('.js')) &&
      !entry.name.endsWith('.d.ts');

    return isValidScript ? [fullPath] : [];
  });
}


export async function loadCommands(dir: string): Promise<Map<string, Command>> {
  const commands = new Map<string, Command>();

  for (const file of findFiles(dir)) {
    const imported = await import(pathToFileURL(file).href);
    const command: Partial<Command> = imported.default ?? imported;

    if (!command?.data?.name || typeof command.execute !== 'function') {
      console.warn(
        `Skipping ${path.relative(process.cwd(), file)}: it doesn't export both "data" and "execute" (unfinished command?).`
      );
      continue;
    }

    const name = command.data.name;
    if (commands.has(name)) {
      throw new Error(
        `Duplicate command name "${name}" in ${file}`
      );
    }

    commands.set(name, command as Command);
  }

  return commands;
}


export async function loadEvents(dir: string): Promise<BotEvent[]> {
  const events: BotEvent[] = [];

  for (const file of findFiles(dir)) {
    const imported = await import(pathToFileURL(file).href);
    const event = (imported.default ?? imported) as Partial<BotEvent>;

    if (Boolean(event?.name) && typeof event.execute === 'function') {
      events.push(event as BotEvent);
    } else {
      console.warn(
        `Skipping ${path.relative(process.cwd(), file)}: it doesn't export an event with "name" and "execute".`
      );
    }
  }

  return events;
}
