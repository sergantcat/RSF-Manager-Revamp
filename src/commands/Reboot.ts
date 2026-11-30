import {
  ChatInputCommandInteraction,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  Colors,
  PermissionFlagsBits,
  SlashCommandBuilder,
  MessageFlags,
} from "discord.js";
import { randomUUID } from "node:crypto";

export const data = new SlashCommandBuilder()
  .setName("reboot")
  .setDescription("Restart the bot");

function createStatusContainer(
  title: string,
  message: string,
  color: number,
  rebootId?: string,
): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(color)
    .addTextDisplayComponents((text) =>
      text.setContent(`## ${title}\n${message}`),
    )
    .addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
    );

  if (rebootId) {
    container.addTextDisplayComponents((text) =>
      text.setContent(`Reboot ID: \`${rebootId}\``),
    );
  }

  return container;
}

export async function execute(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({
      components: [
        createStatusContainer(
          "Permission denied",
          "Administrator permissions are required to use this command.",
          Colors.Red,
        ),
      ],
      flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    });
    return;
  }

  const rebootId = randomUUID();
  await interaction.reply({
    components: [
      createStatusContainer(
        "Reboot initiated",
        "The bot will restart shortly.",
        Colors.Red,
        rebootId,
      ),
    ],
    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
  });

  setTimeout(() => {
    process.exit(0);
  }, 1000);
}
