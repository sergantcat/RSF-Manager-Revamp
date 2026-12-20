import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  InteractionContextType,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { COLORS, type RaidStatus } from "../raids/constants.js";
import {
  cancelRaid,
  changeRaid,
  concludeRaid,
  defaultTimeZone,
  scheduleRaid,
  startRaid,
} from "../raids/handlers.js";
import { panel } from "../raids/render.js";
import { listRaids, raidUnix } from "../raids/repository.js";

const WHEN_DESCRIPTION = "e.g. 20:00, tomorrow 8pm, 2026-12-10 20:00, in 2h";
const TIMEZONE_DESCRIPTION = "Timezone of the time you typed (default: server setting)";

export const data = new SlashCommandBuilder()
  .setName("raid")
  .setDescription("Schedule and run raids")
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((sub) =>
    sub
      .setName("schedule")
      .setDescription("Schedule a raid and announce it in both channels")
      .addStringOption((o) =>
        o.setName("when").setDescription(WHEN_DESCRIPTION).setRequired(true).setMaxLength(60),
      )
      .addStringOption((o) =>
        o.setName("timezone").setDescription(TIMEZONE_DESCRIPTION).setAutocomplete(true),
      )
      .addStringOption((o) =>
        o
          .setName("notersf")
          .setDescription("Note for the participants on the RSF side")
          .setMaxLength(1000),
      )
      .addStringOption((o) =>
        o
          .setName("notehcdf")
          .setDescription("Note for the participants on the HCDF side")
          .setMaxLength(1000),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("change")
      .setDescription("Move a scheduled raid to a new time")
      .addStringOption((o) =>
        o.setName("raid").setDescription("The raid to move").setRequired(true).setAutocomplete(true),
      )
      .addStringOption((o) =>
        o.setName("when").setDescription(WHEN_DESCRIPTION).setRequired(true).setMaxLength(60),
      )
      .addStringOption((o) =>
        o
          .setName("reason")
          .setDescription("Why it's moving (shown to everyone)")
          .setRequired(true)
          .setMaxLength(500),
      )
      .addStringOption((o) =>
        o.setName("timezone").setDescription(TIMEZONE_DESCRIPTION).setAutocomplete(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("cancel")
      .setDescription("Cancel a scheduled raid you host")
      .addStringOption((o) =>
        o
          .setName("raid")
          .setDescription("Raid to cancel")
          .setRequired(true)
          .setAutocomplete(true),
      )
      .addStringOption((o) =>
        o.setName("reason").setDescription("Why it's cancelled (shown to everyone)").setMaxLength(500),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("start")
      .setDescription("Start a scheduled raid and ping everyone who signed up")
      .addStringOption((o) =>
        o.setName("raid").setDescription("Raid to start").setRequired(true).setAutocomplete(true),
      )
      .addStringOption((o) =>
        o
          .setName("server")
          .setDescription("Public or private server")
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
      .setDescription("Wrap up a raid and post the results")
      .addStringOption((o) =>
        o.setName("raid").setDescription("Raid to conclude").setRequired(true).setAutocomplete(true),
      )
      .addStringOption((o) =>
        o.setName("note").setDescription("Note for the wrap-up post").setMaxLength(1000),
      )
      .addAttachmentOption((o) =>
        o.setName("picture").setDescription("Picture of the team who took part"),
      ),
  );

const AUTOCOMPLETE_STATUSES: Record<string, readonly RaidStatus[]> = {
  change: ["scheduled"],
  cancel: ["scheduled"],
  start: ["scheduled"],
  conclude: ["scheduled", "started"],
};

let timeZones: string[] | undefined;

export async function autocomplete(interaction: AutocompleteInteraction): Promise<void> {
  const focused = interaction.options.getFocused(true);
  const search = focused.value.toLowerCase();

  if (focused.name === "timezone") {
    timeZones ??= ["UTC", ...Intl.supportedValuesOf("timeZone").filter((tz) => tz !== "UTC")];
    const fallback = defaultTimeZone();
    const matches = search
      ? timeZones.filter((tz) => tz.toLowerCase().includes(search))
      : [fallback, ...timeZones.filter((tz) => tz !== fallback)];
    await interaction.respond(matches.slice(0, 25).map((tz) => ({ name: tz, value: tz })));
    return;
  }

  if (focused.name !== "raid") {
    await interaction.respond([]);
    return;
  }

  const sub = interaction.options.getSubcommand();
  const statuses = AUTOCOMPLETE_STATUSES[sub] ?? ["scheduled"];
  // Cancel only offers your own raids, unless you can cancel anyone's.
  const ownOnly =
    sub === "cancel" && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
  const raids = await listRaids(
    ownOnly ? { statuses, hostId: interaction.user.id } : { statuses },
  );

  const choices = raids
    .map((raid) => {
      const when = new Date(raidUnix(raid) * 1000)
        .toISOString()
        .replace("T", " ")
        .slice(0, 16);
      const status = raid.status === "scheduled" ? "" : ` [${raid.status}]`;
      return { name: `${when} UTC${status} · ${raid.raidID.slice(0, 8)}`, value: raid.raidID };
    })
    .filter(
      (choice) =>
        choice.name.toLowerCase().includes(search) || choice.value.toLowerCase().includes(search),
    )
    .slice(0, 25);

  await interaction.respond(choices);
}

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  // The command is hidden from members without Moderate Members, but server
  // admins can override that in Integrations settings, so check again.
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
    await interaction.reply({
      components: [
        panel("Access denied", "You need the Moderate Members permission to run raids.", COLORS.error),
      ],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
<<<<<<< HEAD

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
      .setAccentColor(Colors.Blue)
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

   
    // Not Completed
=======
    return;
  }
>>>>>>> ab2c2036f861ca3d741cf79be1a04667e9c5aa4a

  switch (interaction.options.getSubcommand()) {
    case "schedule":
      return scheduleRaid(interaction);
    case "change":
      return changeRaid(interaction);
    case "cancel":
      return cancelRaid(interaction);
    case "start":
      return startRaid(interaction);
    case "conclude":
      return concludeRaid(interaction);
  }
}
