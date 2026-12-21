import {
    SlashCommandBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ChatInputCommandInteraction,
    PermissionFlagsBits,
    AutocompleteInteraction
} from 'discord.js'

export const data = new SlashCommandBuilder()
    .setName('strike')
    .setDescription('Strike Commands')
    .addSubcommand(sub => sub
        .setName('issue')
        .setDescription('Command to issue a strike on a User')
        .addUserOption(o => o
            .setName('user')
            .setDescription('User to Strike')
            .setRequired(true)
        )
        .addStringOption(o => o
            .setName('reason')
            .setDescription('Reason of the Strike')
        )
    )
    .addSubcommand(sub => sub
        .setName('delete')
        .setDescription('Deletes a Strike from the db')
        .addUserOption(o => o
            .setName('user')
            .setDescription('User to Delete Strikes')
            .setRequired(true)
        )
        .addStringOption(o => o
            .setName('strike')
            .setDescription('Strike to Delete from db')
            .setRequired(true)
            .setAutocomplete(true)
        )
    )
    .addSubcommand(o => o
        .setName('fetch')
        .setDescription('Fetches Strikes from the db on a User')
        .addUserOption(o => o
            .setName('user')
            .setDescription('User to fetch strikes')
            .setRequired('false')
        )
    )

    async function execute (interaction:AutocompleteInteraction):Promise<void>{
        const strike = .getFocused('strike')

    }