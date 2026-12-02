import embedGenerator from "#utils/helpers/embedGenerator.js";
import { broadcastEval } from "#utils/sharding/shardUtils.js";

export default {
    name: "leave",
    description: "leaves the specified guild",
    category: "owner",
    usage: {
        required: {
            "guild": "ID of the guild to leave",
        },
    },
    private: true,

    /**
     * @param {import("#utils/log.js")} logger The logger instance for logging errors and warnings
     * @param {import("discord.js").Client} client The Discord client instance
     * @param {import("discord.js").Message} message The message object that triggered the command
     * @param {string[]} args The command arguments
     * @param {Object} flags The command flags
     * @returns {Promise<void>}
     */
    async execute(logger, client, message, args, flags) {
        const guildId = args[0] ?? message.guild.id;
        try {
            // The guild may be handled by another shard
            const { results } = await broadcastEval(client, async (c, id) => {
                const guild = c.guilds.cache.get(id);
                if (!guild) return null;
                await guild.leave();
                return guild.name;
            }, guildId);
            const guildName = results.find(name => name !== null);
            if (!guildName) throw new Error(`Guild ${guildId} not found on any shard`);

            await message.reply({ embeds: [embedGenerator.success(`Left ${guildName}`)] });
        } catch (err) {
            logger.error(err);
            return await message.reply({ embeds: [embedGenerator.error(`Failed to leave ${guildId}`)] });
        }
    },
};