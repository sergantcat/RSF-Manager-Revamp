import type { Knex } from "knex";

// The raids table existed before migrations did, so only create it on a
// fresh database. The columns match what was created by hand.
export async function up(knex: Knex): Promise<void> {
  if (await knex.schema.hasTable("raids")) return;
  await knex.schema.createTable("raids", (table) => {
    table.uuid("raidID").primary();
    table.string("raid_host", 32).notNullable();
    table.timestamp("time", { useTz: true }).notNullable();
    table.string("status", 16).notNullable().defaultTo("scheduled");
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("raids");
}
