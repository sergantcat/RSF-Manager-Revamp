import {
  SlashCommandBuilder,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ChatInputCommandInteraction,
  TextDisplayComponent,
  MediaGalleryBuilder,
  PermissionFlags,
  Colors,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorComponent,
  AutocompleteInteraction,
} from "discord.js";

import randomUUID from 'crypto'


export const data = new SlashCommandBuilder()
  .setName("raid")
  .setDescription("Raid Related CMds")
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addSubcommand((sub) =>
    sub.setName("schedule").setDescription("schedules a raid "),
  )
  .addSubcommand((sub) =>
    sub
      .setName("change")
      .setDescription("Change a Raid Time")
      .addStringOption((o) =>
        o
          .setName("raid")
          .setDescription("The Raid To change")
          .setRequired(true)
          .setAutocomplete(true),
      )
      .addIntegerOption((o) =>
        o
          .setName("timestamp")
          .setDescription("UNIX timestamp (Not in the past)")
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("cancel")
      .setDescription("Cancel an scheduled Raid")
      .addStringOption((o) =>
        o
          .setName("raid")
          .setDescription("Raid to Cancel (Only Raid you Host)")
          .setAutocomplete(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("start")
      .setDescription("Starts a Scheduled Raid")
      .addStringOption((o) =>
        o
          .setName("raid")
          .setDescription("Raid to Start")
          .setAutocomplete(true)
          .setRequired(true),
      )
      .addStringOption((o) =>
        o
          .setName("server")
          .setDescription("Public or private")
          .setRequired(true)
          .addChoices(
            { name: "Public", value: "public" },
            { name: "Private", value: "private" },
          ),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("conclude")
      .setDescription("Concludes a scheduled Raid")
      .addStringOption((o) =>
        o
          .setName("raid")
          .setDescription("Raid to Conclude")
          .setRequired(true)
          .setAutocomplete(true),
      )
      .addStringOption((o) =>
        o
          .setName("note")
          .setDescription("Optional Note to the raid end")
          .setRequired(false),
      )
      .addAttachmentOption((o) =>
        o
          .setName("picture")
          .setDescription("Picture of the Team who participated")
          .setRequired(false),
      ),
  );
export async function autocomplete(
  interaction: AutocompleteInteraction,
): Promise<void> {
  const focused = interaction.options.getFocused(true);

  if (focused.name !== "raid") {
    await interaction.respond([]);
    return;
  }

  if (!interaction.guild) {
    await interaction.respond([]);
    return;
  }

  const scheduledEvents = await interaction.guild.scheduledEvents.fetch();
  const query = focused.value.toLowerCase();

  const choices = [...scheduledEvents.values()]
    .filter((event) => event.name.toLowerCase().includes(query))
    .slice(0, 25)
    .map((event) => ({
      name: event.name,
      value: event.id,
    }));

  await interaction.respond(choices);
}

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  const sub = interaction.options.getSubcommand();
  if (
    !interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)
  ) {
    const container = new ContainerBuilder()
      .setAccentColor(Colors.Red)
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent("## Access Denied"),
      )
      .addSeparatorComponents((SeparatorComponent) =>
        SeparatorComponent.setDivider(true).setSpacing(
          SeparatorSpacingSize.Small,
        ),
      )
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(
          `${interaction.client.user.username} ● <t:${Math.floor(interaction.createdTimestamp / 1000)}:F>`,
        ),
      );

    await interaction.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  }
  if(sub === 'schedule'){

    await db (raids)({
      .insert
    })
  }
}
