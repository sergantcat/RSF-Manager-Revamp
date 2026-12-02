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
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from "discord.js";

import { randomUUID } from "node:crypto";
import { db } from "../db.js";

export const data = new SlashCommandBuilder()
  .setName("raid")
  .setDescription("Raid Related CMds")
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addSubcommand((sub) =>
    sub
      .setName("schedule")
      .setDescription("schedules a raid ")
      .addIntegerOption((o) =>
        o
          .setName("timestamp")
          .setDescription("UNIX timestamp (Not in the past)")
          .setRequired(true),
      )
      .addStringOption((o) =>
        o
          .setName("notersf")
          .setDescription("Note for the participants on the RSF side"),
      )
      .addStringOption((o) =>
        o
          .setName("notehcdf")
          .setDescription("Note for the participants on the HCDF side"),
      ),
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
      )
      .addStringOption(o=>o
        .setName('reason')
        .setDescription('reason')
        .setRequired(true)
      )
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
  if (sub === "schedule") {
    const timestamp = interaction.options.getInteger("timestamp", true);
    const raidid = randomUUID();
    const notersf = interaction.options.getString("notersf")?.trim() || "No Notes";
    const notehcdf =
      interaction.options.getString("notehcdf")?.trim() || "No Notes";
    const noteDisplay = `Raid Notes: \n\`\`\`\n${notersf}\n\`\`\``;
    const reactions_rsf = 0; // Replace with actual logic to get the number of reactions for RSF and HCDF
    const reactions_hcdf = 0; // Replace with actual logic to get the number of reactions for RSF and HCDF
    const noteDisplayhcdf = `Raid Notes: \n\`\`\`\n${notehcdf}\n\`\`\``;

    if (timestamp * 1000 < Date.now()) {
      const container = new ContainerBuilder()
        .setAccentColor(Colors.Red)
        .addTextDisplayComponents((text) =>
          text.setContent(
            "## Scheduling Error\nThat Unix Timestamp is in the past bro",
          ),
        );

      await interaction.reply({
        components: [container],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    await db("raids").insert({
      raidID: raidid,
      raid_host: interaction.user.id,
      time: new Date(timestamp * 1000),
      status: "scheduled",
    });

    const container = new ContainerBuilder()
      .setAccentColor(Colors.Green)
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(
          `### Successfully scheduled a raid for <t:${timestamp}:t>, please don't forget to join. If you can't host it please cancel it.`,
        ),
      )
      .addSeparatorComponents((SeparatorComponent) =>
        SeparatorComponent.setDivider(true).setSpacing(
          SeparatorSpacingSize.Large,
        ),
      )

      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(` Raid ID : \`\`\`${raidid}\`\`\` \n `),
      )
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(noteDisplay),
      );
    const rsfcontainer = new ContainerBuilder()
      .setAccentColor(Colors.Red)
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(
          `# A Raid has been Scheduled for <t:${timestamp}:t>`,
        ),
      )
      .addSeparatorComponents((SeparatorComponent) =>
        SeparatorComponent.setDivider(true).setSpacing(
          SeparatorSpacingSize.Large,
        ),
      )
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent("Listen to the Event Host."),
      )
      .addSeparatorComponents((SeparatorComponent) =>
        SeparatorComponent.setDivider(true).setSpacing(
          SeparatorSpacingSize.Large,
        ),
      )

      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(
          ` Raid ID : \`\`\`${raidid}\`\`\` \nRaid Host : <@${interaction.user.id}>`,
        ),
      )
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(noteDisplay),
      );
    await interaction.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });

    const channelId = process.env.RSF_CHANNEL_ID;
    if (!channelId) {
      throw new Error("RSF_CHANNEL_ID is missing.");
    }
    const channel = await interaction.client.channels.fetch(channelId);
    if (!channel?.isSendable()) {
      throw new Error("RSF_CHANNEL_ID does not identify a sendable channel.");
    }
    const hcdfChannelId = process.env.HCDF_CHANNEL_ID;
    if (!hcdfChannelId) {
      throw new Error("HCDF_CHANNEL_ID is missing.");
    }
    if (hcdfChannelId === channelId) {
      throw new Error("RSF_CHANNEL_ID and HCDF_CHANNEL_ID must be different.");
    }
    const hcdfChannel =
      await interaction.client.channels.fetch(hcdfChannelId);
    if (!hcdfChannel?.isSendable()) {
      throw new Error("HCDF_CHANNEL_ID does not identify a sendable channel.");
    }
    const msg = await channel.send({
      components: [rsfcontainer],
      flags: MessageFlags.IsComponentsV2,
    });
    const rsfreactions = new EmbedBuilder()
      .setColor(Colors.Red)
      .setTitle("Raid Reactions")
      .setDescription(
        `Minimum Reaction Requirement is 3 Reactions to host the Raid.`,
      )
      .addFields(
        { name: "RSF_Reactions", value: `✅ Reactions ${reactions_rsf}` },
        { name: "HCDF_Reactions", value: `✅ Reactions ${reactions_hcdf}` },
      )
      .setFooter({
        text: `${interaction.client.user.username} ● <t:${Math.floor(interaction.createdTimestamp / 1000)}:F> ● Raid ID: ${raidid}`,
      });
    const hcdfcontainer = new ContainerBuilder()
      .setAccentColor(Colors.DarkehrgBlue)
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(`# Warning RSF has scheduled a Raid`),
      )
      .addTextDisplayComponents(TextDisplayComponent=> TextDisplayComponent
        .setContent('Follow the Leaders instructions')
      )
      .addSeparatorComponents((SeparatorComponent) =>
        SeparatorComponent.setDivider(true).setSpacing(
          SeparatorSpacingSize.Large,
        ),
      )
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(
          ` Raid ID : \`\`\`${raidid}\`\`\` \nRaid Host : <@${interaction.user.id}>`,
        ),
      )
      .addTextDisplayComponents((TextDisplayComponent) =>
        TextDisplayComponent.setContent(noteDisplayhcdf),
      );
    const hcdfMsg = await hcdfChannel.send({
      components: [hcdfcontainer],
      flags: MessageFlags.IsComponentsV2,
    });
    await msg.react("✅");
    await hcdfMsg.react("✅");
       const hcdfreactions = new EmbedBuilder()
      .setColor(Colors.Red)
      .setTitle("Raid Reactions")
      .setDescription(
        `Minimum Reaction Requirement is 3 Reactions to host the Raid.`,
      )
      .addFields(
        { name: "RSF_Reactions", value: `✅ Reactions ${reactions_rsf}` },
        { name: "HCDF_Reactions", value: `✅ Reactions ${reactions_hcdf}` },
      )
      .setFooter({
        text: `${interaction.client.user.username} ● <t:${Math.floor(interaction.createdTimestamp / 1000)}:F> ● Raid ID: ${raidid}`,
      });
    await channel.send({ embeds: [rsfreactions] });
    await hcdfChannel.send({ embeds: [hcdfreactions] });
  }
  if(sub === "change") {
    const timestamp = interaction.options.getInteger('timestamp')
    const raid = interaction.options.getString('raid')
    const reason =
      interaction.options.getString("reason")?.trim() || "No Reason given";
    const reason = `Raid Change Reason: \n\`\`\`\n${reaason}\n\`\`\``;

    await db ('raid') ({
      .change()
    })
    
    // Not Completed

  }
}
