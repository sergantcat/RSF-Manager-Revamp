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
} from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("warn")
  .setDescription("Warn a user.")
  .addUserOption((option) =>
    option
      .setName("user")
      .setDescription("The user to warn.")
      .setRequired(true),
  );
