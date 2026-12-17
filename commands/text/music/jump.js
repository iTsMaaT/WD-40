import embedGenerator from "#utils/helpers/embedGenerator.js"; 
import { useQueue } from "discord-player";
import { findBestMatch, algorithms } from "#utils/algorithms/findBestMatch.js";
import extractNumbersAndStrings from "#utils/functions/extractNumbersAndStrings.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";

export default {
    name: "jump",
    description: "Skips to a precise song in the queue",
    usage: {
        required: {
            "song number or title": "the song number or title in the queue to jump to, titles must be encased in quotes(\"<title>\")",
        },
    },
    category: "music",
    aliases: ["skipto"],
    examples: ["3", "\"Never Gonna Give You Up\""],
    inVoiceChannel: true,
    inSameVoiceChannel: true,

    /**
     * @param {import("#utils/log.js")} logger The logger instance for logging errors and warnings
     * @param {import("discord.js").Client} client The Discord client instance
     * @param {import("discord.js").Message} message The message object that triggered the command
     * @param {string[]} args The command arguments
     * @param {Object} flags The command flags
     * @returns {Promise<void>}
     */
    async execute(logger, client, message, args, flags) {
        const queue = useQueue();
        if (!args[0]) 
            return await message.reply({ embeds: [embedGenerator.error("Please enter a number or title to skip to.")] });
        if (!queue || !queue.tracks) 
            return await message.reply({ embeds: [embedGenerator.error("There is nothing in the queue.")] });

        let fullQuery = args.join(" ");
        if (!(fullQuery.startsWith("\"") && fullQuery.endsWith("\""))) fullQuery = `"${fullQuery}"`;
        const matchedQueries = extractNumbersAndStrings(fullQuery);
        if (matchedQueries.length !== 1) 
            return await message.reply({ embeds: [embedGenerator.error("Please enter a valid number or title. (refer to the help command for more info)")] });
        
        const query = matchedQueries[0];
        const targetPosition = isNaN(query) 
            ? queue.tracks.map(track => track.title).indexOf(findBestMatch(algorithms.FUZZY_MATCH, query, queue.tracks.store.map(track => track.title)).match)
            : parseInt(query) - 1;

        if (targetPosition >= queue.tracks.store.length || targetPosition < 0) 
            return await message.reply({ embeds: [embedGenerator.error("Please enter a number between 1 and " + queue.tracks.store.length)] });

        const trackResolvable = queue.tracks.at(targetPosition);

        if (!trackResolvable) 
            return await message.reply({ embeds: [embedGenerator.error("Couldn't find song to skip to.")] });

        const jumpConfirmationEmbed = embedGenerator.info({
            title: "Jump to song?",
            description: `Skip to [${trackResolvable.title}](${trackResolvable.url})`,
        });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("confirmJump")
                .setLabel("Jump")
                .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
                .setCustomId("cancel")
                .setLabel("Cancel")
                .setStyle(ButtonStyle.Danger),
        );

        const jumpConfirmationMessage = await message.reply({
            embeds: [jumpConfirmationEmbed],
            components: [row],
        });

        try {
            const interaction = await jumpConfirmationMessage.awaitMessageComponent({
                filter: (inter) => inter.user.id === message.author.id,
                time: 15000,
            });

            row.components.forEach((component) => component.setDisabled(true));

            if (interaction.customId === "confirmJump") {
                // Answer the click right away: Discord drops interactions not answered within 3 seconds,
                // and skipTo() only resolves once the new track has started, which can take longer
                await interaction.update({ embeds: [embedGenerator.info({ title: "Jumping to song..." })], components: [row] });
                await queue.node.skipTo(trackResolvable);
                jumpConfirmationEmbed.data.title = "Jumped to song";
                await jumpConfirmationMessage.edit({ embeds: [jumpConfirmationEmbed] });
            } else if (interaction.customId === "cancel") {
                await interaction.update({ embeds: [embedGenerator.info({ title: "Cancelled" })], components: [row] });
            }
        } catch (error) {
            logger.error(error);
            row.components.forEach((component) => component.setDisabled(true));
            await jumpConfirmationMessage.edit({ embeds: [embedGenerator.error("An error occurred while jumping to the song")], components: [row] });
        }
    },
};