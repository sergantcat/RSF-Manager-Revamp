import {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ButtonBuilder,
    ActionRow,
    ButtonStyle,
    ChatInputCommandInteraction,
    PermissionFlagsBits
} from 'discord.js'

export const data = new SlashCommandBuilder()
.setName('strike')
.setDescription('Strike Commands')
.addSubcommand(sub=>sub
    .setName('issue')
    .setDescription('Command to issue a strike on a User')
    .addUserOption(o=>o
        .setName('user')
        .setDescription('User to Strike')
        .setRequired(true)
    )
    .addStringOption(o=>o
        .setName('reason')
        .setDescription('Reason of the Strike')
    )
)
// Not completed