import type { Knex } from "knex";

// Where each raid's posts live (so the bot never has to search channel
// history), plus what's needed to redraw a post in any state.
const columns = (knex: Knex): Record<string, (table: Knex.AlterTableBuilder) => void> => ({
  rsf_channel_id: (t) => t.string("rsf_channel_id", 32),
  rsf_message_id: (t) => t.string("rsf_message_id", 32),
  hcdf_channel_id: (t) => t.string("hcdf_channel_id", 32),
  hcdf_message_id: (t) => t.string("hcdf_message_id", 32),
  note_rsf: (t) => t.text("note_rsf"),
  note_hcdf: (t) => t.text("note_hcdf"),
  server: (t) => t.string("server", 16),
  change_reason: (t) => t.text("change_reason"),
  cancel_reason: (t) => t.text("cancel_reason"),
  conclusion_note: (t) => t.text("conclusion_note"),
  reminder_sent_at: (t) => t.timestamp("reminder_sent_at", { useTz: true }),
  started_at: (t) => t.timestamp("started_at", { useTz: true }),
  ended_at: (t) => t.timestamp("ended_at", { useTz: true }),
  created_at: (t) => t.timestamp("created_at", { useTz: true }).defaultTo(knex.fn.now()),
});

export async function up(knex: Knex): Promise<void> {
  for (const [name, add] of Object.entries(columns(knex))) {
    if (!(await knex.schema.hasColumn("raids", name))) {
      await knex.schema.alterTable("raids", add);
    }
  }
  await knex.raw("create index if not exists raids_rsf_message_id_idx on raids (rsf_message_id)");
  await knex.raw("create index if not exists raids_hcdf_message_id_idx on raids (hcdf_message_id)");
  await knex.raw("create index if not exists raids_status_time_idx on raids (status, time)");
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw("drop index if exists raids_rsf_message_id_idx");
  await knex.raw("drop index if exists raids_hcdf_message_id_idx");
  await knex.raw("drop index if exists raids_status_time_idx");
  await knex.schema.alterTable("raids", (table) => {
    table.dropColumns(...Object.keys(columns(knex)));
  });
}
