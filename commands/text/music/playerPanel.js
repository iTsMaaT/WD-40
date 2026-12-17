import { getEventLoopLag } from "#root/utils/helpers/player/playerHelpers.js";
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    StringSelectMenuBuilder,
} from "discord.js";
import embedGenerator from "#utils/helpers/embedGenerator.js";
import { useQueue, useHistory, QueueRepeatMode } from "discord-player";
import { getLoopMode, getPauseMode, getTrackSourceId, formatTrackAuthors } from "#root/utils/helpers/player/playerHelpers.js";
import { findBestMatch, algorithms } from "#utils/algorithms/findBestMatch.js";

export default {
    name: "playerpanel",
    description: "Show the player panel with controls",
    aliases: ["pp"],
    category: "music",
    private: true,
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
        const history = useHistory();

        if (!queue || !queue.currentTrack)
            return await message.reply({ embeds: [embedGenerator.error("There is nothing playing right now.")] });


        const track = queue.currentTrack;

        const embed = embedGenerator.info({
            title: "Now Playing",
            description:
                `${track.url ? `[${track.title}](${track.url})` : track.title}\n` +
                `Requested by: ${track.requestedBy?.displayName || "N/A"}`,
            thumbnail: { url: track.thumbnail },
            fields: [
                { name: "Author", value: formatTrackAuthors(track) },
                { name: "Progress", value: queue.node.getTimestamp()?.progress ? `${queue.node.getTimestamp().progress}%` : "0%" },
                { name: "Loop mode", value: getLoopMode(queue), inline: true },
                { name: "Play mode", value: getPauseMode(queue), inline: true },
                { name: "Extractor", value: `\`${getTrackSourceId(track)}\`` },
            ],
            footer: { text: `Event Loop Lag: ${getEventLoopLag().toFixed(0)}ms` },
        }).withAuthor(track.requestedBy || message.author);

        const loopButton = new ButtonBuilder()
            .setCustomId("loop")
            .setLabel("🔁")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(!queue.currentTrack);

        const backButton = new ButtonBuilder()
            .setCustomId("back")
            .setLabel("⏮")
            .setStyle(ButtonStyle.Success)
            .setDisabled(!history || !history.tracks.store.length);

        const playPauseButton = new ButtonBuilder()
            .setCustomId("playPause")
            .setLabel(queue.node.isPaused() ? "▶️" : "⏸️")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(!queue.currentTrack);

        const nextButton = new ButtonBuilder()
            .setCustomId("next")
            .setLabel("⏭")
            .setStyle(ButtonStyle.Success)
            .setDisabled(!queue || !queue.tracks.store.length);

        const stopButton = new ButtonBuilder()
            .setCustomId("stop")
            .setLabel("⏹")
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!queue || !queue.tracks.store.length);

        const shuffleButton = new ButtonBuilder()
            .setCustomId("shuffle")
            .setLabel("🔀")
            .setStyle(ButtonStyle.Primary)
            .setDisabled(!queue || !queue.tracks.size < 2);

        const selectMenu = new StringSelectMenuBuilder()
            .setCustomId("selectTrack")
            .setPlaceholder("Select a track to jump to")
            .addOptions(
                // eslint-disable-next-line no-shadow
                queue.tracks.store.slice(0, 20).map((track, index) => ({
                    label: track.title.substring(0, 100),
                    description: formatTrackAuthors(track).substring(0, 100),
                    value: track.title.substring(0, 100),
                })),
            );

        const row = new ActionRowBuilder().addComponents(loopButton, backButton, playPauseButton, nextButton, stopButton, shuffleButton);
        const row2 = new ActionRowBuilder().addComponents(selectMenu);

        const sentMessage = await message.reply({ embeds: [embed], components: [row, row2] });

        const filter = (interaction) => interaction.user?.voice?.channel?.id === message.author?.voice?.channel?.id;
        const collector = sentMessage.createMessageComponentCollector({ filter, time: 60000 });

        collector.on("collect", async (interaction) => {
            if (!queue || !queue.currentTrack)
                return await interaction.update({ embeds: [embedGenerator.error("There is nothing playing right now.")], components: [] });

            // Acknowledge the click right away: Discord drops interactions not answered within 3 seconds, and
            // skip / back / track selection only resolve once the new track has started, which can take longer
            await interaction.deferUpdate();

            try {
                switch (interaction.customId) {
                    case "loop":
                        queue.setRepeatMode(queue.repeatMode == QueueRepeatMode.OFF ? QueueRepeatMode.TRACK : QueueRepeatMode.OFF);
                        break;
                    case "back":
                        await history.previous();
                        break;
                    case "playPause":
                        await queue.node.setPaused(!queue.node.isPaused());
                        break;
                    case "next":
                        await queue.node.skip();
                        break;
                    case "stop":
                        await queue.delete();
                        break;
                    case "shuffle":
                        queue.tracks.shuffle();
                        break;
                    case "selectTrack":
                        // eslint-disable-next-line no-shadow
                        await queue.node.skipTo(queue.tracks.map(track => track.title).indexOf(interaction.values[0]));
                        break;
                }
            } catch (error) {
                logger.error(error);
            }

            await wait(500);

            const updatedTrack = queue.currentTrack;
            // Stopped, or skipped past the last track
            if (!updatedTrack) {
                collector.stop("nothingPlaying");
                return await interaction.editReply({ embeds: [embedGenerator.info("There is nothing playing anymore.")], components: [] });
            }

            const updatedEmbed = embedGenerator.info({
                title: "Now Playing",
                description:
                    `${updatedTrack.url ? `[${updatedTrack.title}](${updatedTrack.url})` : updatedTrack.title}\n` +
                    `Requested by: ${updatedTrack.requestedBy?.displayName || "N/A"}`,
                thumbnail: { url: updatedTrack.thumbnail },
                fields: [
                    { name: "Author", value: formatTrackAuthors(updatedTrack) },
                    { name: "Progress", value: queue.node.getTimestamp()?.progress ? `${queue.node.getTimestamp().progress}%` : "0%" },
                    { name: "Loop mode", value: getLoopMode(queue), inline: true },
                    { name: "Play mode", value: getPauseMode(queue), inline: true },
                    { name: "Extractor", value: `\`${getTrackSourceId(updatedTrack)}\`` },
                ],
                footer: { text: `Event Loop Lag: ${getEventLoopLag().toFixed(0)}ms` },
            }).withAuthor(updatedTrack.requestedBy || message.author);

            loopButton.setDisabled(!queue.currentTrack);
            backButton.setDisabled(!history || !history.tracks.store.length);
            playPauseButton.setDisabled(!queue.currentTrack);
            playPauseButton.setLabel(queue.node.isPaused() ? "▶️" : "⏸️");
            nextButton.setDisabled(!queue || !queue.tracks.store.length);
            stopButton.setDisabled(!queue || !queue.tracks.store.length);
            shuffleButton.setDisabled(!queue || !queue.tracks.size < 2);

            await interaction.editReply({ embeds: [updatedEmbed], components: [row, row2] });
        });

        collector.on("end", async (collected, reason) => {
            const updatedTrack = queue.currentTrack;
            // Already replaced by the "nothing playing" message (or there is no track to show anymore)
            if (reason === "nothingPlaying") return;
            if (!updatedTrack) return await sentMessage.edit({ embeds: [embedGenerator.info("There is nothing playing anymore.")], components: [] }).catch(() => null);
            const updatedEmbed = embedGenerator.info({
                title: "Now Playing",
                description:
                    `${updatedTrack.url ? `[${updatedTrack.title}](${updatedTrack.url})` : updatedTrack.title}\n` +
                    `Requested by: ${updatedTrack.requestedBy?.displayName || "N/A"}`,
                thumbnail: { url: updatedTrack.thumbnail },
                fields: [
                    { name: "Author", value: formatTrackAuthors(updatedTrack) },
                    { name: "Progress", value: queue.node.getTimestamp()?.progress ? `${queue.node.getTimestamp().progress}%` : "0%" },
                    { name: "Loop mode", value: getLoopMode(queue), inline: true },
                    { name: "Play mode", value: getPauseMode(queue), inline: true },
                    { name: "Extractor", value: `\`${getTrackSourceId(updatedTrack)}\`` },
                ],
                footer: { text: `Event Loop Lag: ${getEventLoopLag().toFixed(0)}ms` },
            }).withAuthor(updatedTrack.requestedBy || message.author);

            playPauseButton.setLabel(queue.node.isPaused() ? "▶️" : "⏸️");
            row.components.forEach((component) => component.setDisabled(true));
            await sentMessage.edit({ embeds: [updatedEmbed], components: [row] });
        });

        collector.on("ignore", (interaction) => {
            interaction.reply({ embeds: [embedGenerator.warning("You are not in the same voice channel as me.")], ephemeral: true });
        });
    },
};