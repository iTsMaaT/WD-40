import embedGenerator from "#utils/helpers/embedGenerator.js"; 
import { useQueue, useMainPlayer } from "discord-player";
import { findBestMatch, algorithms } from "#utils/algorithms/findBestMatch.js";
import extractNumbersAndStrings from "#utils/functions/extractNumbersAndStrings.js";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";

export default {
    name: "move",
    description: "Moves a song to a specific position in the queue",
    usage: {
        required: {
            "from": "the song number to go from",
            "to": "the song number to go to",
        },
    },
    category: "music",
    examples: ["3 5", "\"Never Gonna Give You Up\" 5", "\"toto africa\" \"Never Gonna Give You Up\""],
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
        if (!queue || !queue.tracks) return await message.reply({ embeds: [embedGenerator.error("There is nothing in the queue.")] });

        const fullQuery = args.join(" ");
        const matchedQueries = extractNumbersAndStrings(fullQuery);
        if (matchedQueries.length !== 2) return await message.reply({ embeds: [embedGenerator.error("Please enter two numbers / queries (the queries must be encased in quotes(\"))")] });
        const fromQuery = matchedQueries[0];
        const toQuery = matchedQueries[1];

        const fromPosition = isNaN(fromQuery) ? queue.tracks.map(track => track.title).indexOf(findBestMatch(algorithms.FUZZY_MATCH, fromQuery, queue.tracks.store.map(track => track.title)).match) : parseInt(fromQuery) - 1;
        const toPosition = isNaN(toQuery) ? queue.tracks.map(track => track.title).indexOf(findBestMatch(algorithms.FUZZY_MATCH, toQuery, queue.tracks.store.map(track => track.title)).match) : parseInt(toQuery) - 1;      

        if (fromPosition > queue.tracks.store.length || toPosition > queue.tracks.store.length) 
            return await message.reply({ embeds: [embedGenerator.error("Please enter a number between 1 and " + queue.tracks.store.length)] });

        const moveConfirmationEmbed = embedGenerator.info({
            title: "Move song?",
            description: `from [${queue.tracks.store[fromPosition].title}](${queue.tracks.store[fromPosition].url}) to [${queue.tracks.store[toPosition].title}](${queue.tracks.store[toPosition].url})`,
        });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("moveSong")
                .setLabel("Move")
                .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
                .setCustomId("cancel")
                .setLabel("Cancel")
                .setStyle(ButtonStyle.Danger),
        );

        const moveConfirmationMessage = await message.reply({
            embeds: [moveConfirmationEmbed],
            components: [row],
        });

        try {
            const interaction = await moveConfirmationMessage.awaitMessageComponent({
                filter: (inter) => inter.user.id === message.author.id,
                time: 15000,
            }).catch(async () => {
                row.components.forEach((component) => component.setDisabled(true));
                await moveConfirmationMessage.edit({ embeds: [embedGenerator.error("Timed out")], components: [row] });
                return null;
            });

            if (!interaction) return;

            if (interaction.customId === "moveSong") {
                await moveConfirmationMessage.edit({ embeds: [embedGenerator.info({ title: "Moving song..." })] });
                queue.node.move(queue.tracks.store[fromPosition], toPosition);
                moveConfirmationEmbed.data.title = "Moved song";
                await moveConfirmationMessage.edit({ embeds: [moveConfirmationEmbed] });
            } else if (interaction.customId === "cancel") {
                await moveConfirmationMessage.edit({ embeds: [embedGenerator.info({ title: "Cancelled" })] });
            }

            row.components.forEach((component) => component.setDisabled(true));
            await interaction.update({ components: [row] });
        } catch (error) {
            logger.error(error);
            await moveConfirmationMessage.edit({ embeds: [embedGenerator.error("An error occured while moving the song")] });
        }

    },
};