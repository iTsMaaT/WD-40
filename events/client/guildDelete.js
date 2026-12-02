import { Events } from "discord.js";
import GuildManager from "#guildManager";
import { repositories } from "#utils/db/tableManager.js";
import dbManager from "#utils/db/databaseManager.js";
import { ownsGuild, sendToChannel } from "#utils/sharding/shardUtils.js";

export default {
    name: Events.GuildDelete,
    once: false,
    log: true,
    /**
     * Updates guild activity records and announces when the bot leaves an available guild.
     * @param {import("discord.js").Client} client The Discord client.
     * @param {object} logger The application logger.
     * @param {import("discord.js").Guild} guild The guild the bot left or lost access to.
     */
    async execute(client, logger, guild) {
        if (dbManager.dbExists()) {
            try {
                const DBguildIDs = (await repositories.guildsettings.select()).map(item => item.guildId);
                // Only guilds of this shard: the others aren't in this shard's cache
                const notInGuildIds = DBguildIDs.filter(id => !client.guilds.cache.has(id) && ownsGuild(client, id));
                for (const notInGuildId of notInGuildIds) 
                    await GuildManager.SetActiveOrCreate({ id: notInGuildId }, false);
            } catch (error) {
                logger.error("Error while deleting guild from database: " + error);
            }
        }
        
        if (!guild.available || !guild.name) return;
        logger.info(`The bot has been removed from \`${guild.name}\``);
        await sendToChannel(client, process.env.GUILD_UPDATE_ID, `The bot has been removed from \`${guild.name}\``);
    },
};