import type { Knex } from "knex";
import * as createRaids from "./001_create_raids.js";
import * as raidPosts from "./002_raid_posts.js";

// Migrations are listed here instead of loaded from a folder, so they work
// the same however the bot is started. Add new ones to the end; never edit or
// reorder ones that have already run.
interface Migration extends Knex.Migration {
  name: string;
}

const migrations: Migration[] = [
  { name: "001_create_raids", ...createRaids },
  { name: "002_raid_posts", ...raidPosts },
];

export const migrationSource: Knex.MigrationSource<Migration> = {
  getMigrations: async () => migrations,
  getMigrationName: (migration) => migration.name,
  getMigration: async (migration) => migration,
};
