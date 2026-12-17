import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { useQueue, useMainPlayer, useHistory } from "discord-player";
import formatDuration from "#utils/functions/formatDuration.js";
import { formatTrackAuthors } from "#root/utils/helpers/player/playerHelpers.js";
import embedGenerator from "#utils/helpers/embedGenerator.js";
import { findBestMatch, algorithms } from "#utils/algorithms/findBestMatch.js";

export default {
    name: "queue",
    description: "Shows the current queue and / or history",
    usage: {
        optional: {
            "search|s": {
                description: "Searches for a song in the queue",
            },
        },
    },
    category: "music",
    aliases: ["q"],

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
        const history = useHistory();

        if (!queue || !queue.currentTrack) return await message.reply({ embeds: [embedGenerator.error("There is nothing in the queue / currently playing.")] });
        const tracks = queue.tracks ? queue.tracks.store : [];
        const historyTracks = history?.tracks?.store?.length > 0 ? history.tracks.store : []; // Reverse history if it's not empty
        const currentTrack = queue.currentTrack;

        const fieldPerPage = 10;
        let counter = 0;
        const trackPages = [];
        const historyPages = [];
        const trackFields = [];
        const historyFields = [];

        if (flags["search|s"]) {
            const search = args.join(" ");
            const bestMatch = findBestMatch(algorithms.FUZZY_MATCH, search, tracks.map(track => track.title));
            const matches = bestMatch.matches.slice(0, 5);
        
            if (matches.length === 0) 
                return await message.reply({ embeds: [embedGenerator.error("No results found")] });
        
            const maxIndexLength = tracks.length.toString().length;
        
            const description = matches.map(match => {
                const arrayPosition = tracks.findIndex(t => t.title === match.value);
                const paddedIndex = (arrayPosition + 1).toString().padStart(maxIndexLength, " ");
                const trackTitle = tracks[arrayPosition].title;
        
                const boldedTitle = trackTitle.replace(new RegExp(`(${search})`, "gi"), "**$1**");
        
                return `[\`${paddedIndex}\`] - ${boldedTitle} - ${formatTrackAuthors(tracks[arrayPosition])}`;
            }).join("\n");
        
            return await message.reply({
                embeds: [embedGenerator.info({
                    title: `Search results for [${search}]`,
                    description: description,
                }).withAuthor(message.author)],
            });
        }
        

        const maxTrackIndexLength = tracks.length.toString().length;
        const maxHistoryIndexLength = historyTracks.length.toString().length;

        tracks.map((track, index) => {
            const paddedIndex = (index + 1).toString().padStart(maxTrackIndexLength, " ");
            trackFields.push({
                name: `[${paddedIndex}] - ${track.title} - ${formatTrackAuthors(track)}`,
                value: `requested by : ${track.requestedBy?.displayName ?? "N/A"}`,
            });
        });

        historyTracks.map((track, index) => {
            const paddedIndex = (-1 * (index + 1)).toString().padStart(maxHistoryIndexLength + 1, " ");
            historyFields.push({
                name: `[${paddedIndex}] - ${track.title} - ${formatTrackAuthors(track)}`,
                value: `requested by : ${track.requestedBy?.displayName ?? "N/A"}`,
            });
        });


        for (let i = 0; i < trackFields.length; i += fieldPerPage) {
            const chunk = trackFields.slice(i, i + fieldPerPage);
            trackPages.push(chunk);
        }

        for (let i = 0; i < historyFields.length; i += fieldPerPage) {
            const chunk = historyFields.slice(i, i + fieldPerPage);
            historyPages.push(chunk);
        }

        historyPages.reverse();
        // The page after the history is always the upcoming tracks, even when nothing is queued after the current track
        if (trackPages.length === 0) trackPages.push([]);
        
        const alltracks = [...historyPages, ...trackPages];

        const FirstPage = new ButtonBuilder()
            .setCustomId("first")
            .setLabel("Page 0")
            .setStyle(ButtonStyle.Success);

        const LastPage = new ButtonBuilder()
            .setCustomId("last")
            .setLabel("▶▶")
            .setStyle(ButtonStyle.Success);

        const NextPage = new ButtonBuilder()
            .setCustomId("next")
            .setLabel("▶")
            .setStyle(ButtonStyle.Primary);

        const PreviousPage = new ButtonBuilder()
            .setCustomId("previous")
            .setLabel("◀")
            .setStyle(ButtonStyle.Primary);

        const PageNumber = new ButtonBuilder()
            .setCustomId("page")
            .setLabel(`${counter - historyPages.length} / ${alltracks.length - historyPages.length - 1}`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(true);

        const row = new ActionRowBuilder()
            .addComponents(FirstPage, PreviousPage, PageNumber, NextPage, LastPage);

        const setEmbed = (count) => {
            const embed = {
                title: "Queue for the current guild",
                description: `Currently playing : **${currentTrack.title}** - ${formatTrackAuthors(currentTrack)}` +
                    (tracks.length === 0 && count >= historyPages.length ? "\n\nNothing is queued after this track." : ""),
                color: 0xffffff,
                fields: alltracks[count],
                footer: { text: `Estimated time left: ${formatDuration(queue.estimatedDuration)}` },
            };
            if ((counter - historyPages.length) < 0) embed.title = "History for the current guild";

            return embed;
        };

        const updateComponents = (count) => {
            row.components[0].setDisabled(count === historyPages.length);
            row.components[1].setDisabled(count === 0);
            row.components[2].setLabel(`${counter - historyPages.length} / ${alltracks.length - historyPages.length - 1}`);
            row.components[3].setDisabled(count === alltracks.length - 1);
            row.components[4].setDisabled(count === alltracks.length - 1);
        };

        counter = historyPages.length;
        updateComponents(counter);

        const helpMessage = await message.reply({
            embeds: [setEmbed(counter)],
            components: [row],
            allowedMentions: { repliedUser: false },
        });

        const filter = (interaction) => {
            if (interaction.user.id === message.author.id) return true;
        };

        const collector = helpMessage.createMessageComponentCollector({
            time: 120000,
            dispose: true,
        });
        
        collector.on("collect", async (interaction) => {
            if (interaction.customId === "next") 
                counter++;
            else if (interaction.customId === "previous") 
                counter--;
            else if (interaction.customId === "first") 
                counter = historyPages.length;
            else if (interaction.customId === "last") 
                counter = alltracks.length - 1;
            
            if (counter < 0) counter = 0;
            if (counter > alltracks.length) counter = alltracks.length;

            updateComponents(counter);

            helpMessage.edit({
                embeds: [setEmbed(counter)],
                components: [row],
            });

            await interaction.update({
                embeds: [setEmbed(counter)],
                components: [row],
            });
        });

        collector.on("end", async () => {
            row.components.forEach(component => {
                component.setDisabled(true);
            });
            await helpMessage.edit({
                embeds: [setEmbed(counter)],
                components: [row],
            });
        });
    },
};
