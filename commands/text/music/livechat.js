import embedGenerator from "#utils/helpers/embedGenerator.js";
import { useQueue } from "discord-player";
import { toggleLiveChat } from "#root/utils/helpers/player/playerLiveChat.js";

export default {
    name: "livechat",
    description: "Enables or disables livechat",
    category: "music",
    aliases: ["lc"],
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
        if (!queue || !queue.tracks || !queue.currentTrack) return await message.reply({ embeds: [embedGenerator.error("There is nothing playing.")] });

        const currentTrack = queue.currentTrack;

        if (!currentTrack.live && !currentTrack.raw?.live) return await message.reply({ embeds: [embedGenerator.error("The current track is not a live stream.")] });
        
        let livechatEnabled;
        try { 
            livechatEnabled = await toggleLiveChat(currentTrack.url, message.channel);
        } catch (error) {
            logger.error(error);
            return await message.reply({ embeds: [embedGenerator.error("Failed to enable livechat.")] });
        }

        await message.reply({ embeds: [embedGenerator.info(`Livechat ${livechatEnabled ? "enabled" : "disabled"}.`)] });
    },
};