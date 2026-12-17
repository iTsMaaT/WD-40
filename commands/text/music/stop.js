import embedGenerator from "#utils/helpers/embedGenerator.js";
import { useQueue, useMainPlayer } from "discord-player";

export default {
    name: "stop",
    description: "Stop currently playing queue",
    category: "music",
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
        if (!queue) {
            message.reply({ embeds: [embedGenerator.warning("There is no music playing.")] });
            return message.guild?.me?.voice?.setChannel(null).catch(() => null);
        }
            
        await queue.delete();

        message.reply({ embeds: [embedGenerator.info({ title: "Stopped!" }).withAuthor(message.author)] });
    },
};