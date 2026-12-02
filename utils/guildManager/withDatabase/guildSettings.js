import { eq, and, inArray } from "drizzle-orm";
import logger from "#utils/log.js";
import config from "#utils/config/configUtils.js";
import { repositories, schema } from "../../db/tableManager.js";
import { ownsGuild } from "#utils/sharding/shardUtils.js";

const prefixes = {};
const responses = {};
const personality = {};

const INIT_BATCH_SIZE = 500;

/**
 * Runs a batched operation over an array in fixed-size chunks.
 * @async
 * @param {Array} items - The items to process.
 * @param {Function} fn - Async function receiving each chunk.
 */
async function inChunks(items, fn) {
    for (let i = 0; i < items.length; i += INIT_BATCH_SIZE)
        await fn(items.slice(i, i + INIT_BATCH_SIZE));
}

/**
 * Initializes the settings for all guilds, adding them to the database if they do not exist.
 * Loads the whole table in one query and applies inserts / active-flag changes in batches.
 * @async
 * @param {import("discord.js").Collection<string, object>} guilds - The bot's guild collection.
 * @param {object} client - The Discord client instance.
 */
async function init(guilds, client) {
    const defaultPrefix = config.get("defaultPrefix");
    const defaultPersonality = config.get("defaultPersonality");

    const rows = await repositories.guildsettings.select();
    const dbById = new Map(rows.map(row => [row.guildId, row]));

    const toInsert = [];
    const toReactivate = [];

    for (const guild of guilds.values()) {
        const settings = dbById.get(guild.id);
        if (!settings) {
            toInsert.push({
                guildId: guild.id,
                guildName: guild.name,
                prefix: defaultPrefix,
                responses: false,
                personality: defaultPersonality,
            });
        } else if (!settings.active) {
            toReactivate.push(guild.id);
        }

        prefixes[guild.id] = settings?.prefix ?? defaultPrefix;
        responses[guild.id] = settings?.responses ?? false;
        personality[guild.id] = settings?.personality ?? defaultPersonality;
    }

    // Only touch guilds still flagged active that the bot is no longer in.
    // Guilds handled by other shards aren't in this shard's cache, so leave them alone.
    const toDeactivate = rows
        .filter(row => row.active && !guilds.has(row.guildId) && ownsGuild(client, row.guildId))
        .map(row => row.guildId);

    await inChunks(toInsert, chunk => repositories.guildsettings.insert(chunk));
    await inChunks(toReactivate, chunk =>
        repositories.guildsettings.update({ active: true }).where(inArray(schema.guildsettings.guildId, chunk)));
    await inChunks(toDeactivate, chunk =>
        repositories.guildsettings.update({ active: false }).where(inArray(schema.guildsettings.guildId, chunk)));

    console.log(`Guild settings: ${rows.length} loaded, ${toInsert.length} added, ${toReactivate.length} reactivated, ${toDeactivate.length} deactivated.`);
}

/**
 * Sets a guild as active or inactive, adding it to the database if it does not exist.
 * @async
 * @param {object} guild - The guild object to update or create.
 * @param {boolean} [status=true] - The active status to set for the guild.
 */
async function SetActiveOrCreate(guild, status = true) {
    if (await CheckIfGuildExists(guild))
        await UpdateGuild(guild, { active: status });
    else
        await AddGuildToDatabase(guild);
}

/**
 * Checks if a guild exists in the database.
 * @async
 * @param {object} guild - The guild object to check.
 * @returns {Promise<boolean>} Resolves to `true` if the guild exists, otherwise `false`.
 */
async function CheckIfGuildExists(guild) {
    const result = await repositories.guildsettings.select().where(eq(schema.guildsettings.guildId, guild.id));
    return result.length > 0;
}

/**
 * Adds a guild to the database and initializes its default settings.
 * @async
 * @param {object} guild - The guild object to add.
 */
async function AddGuildToDatabase(guild) {
    await repositories.guildsettings.insert({
        guildId: guild.id,
        guildName: guild.name,
        prefix: config.get("defaultPrefix"),
        responses: false,
        personality: config.get("defaultPersonality"),
    });
    prefixes[guild.id] = config.get("defaultPrefix");
    responses[guild.id] = false;
    personality[guild.id] = config.get("defaultPersonality");
}

/**
 * Retrieves the settings for a given guild.
 * @async
 * @param {object} guild - The guild object to retrieve settings for.
 * @returns {Promise<object>} Resolves with the guild settings.
 */
async function GetGuildSettings(guild) {
    return (await repositories.guildsettings.select().where(eq(schema.guildsettings.guildId, guild.id)).limit(1))[0] ?? {};
}

/**
 * Updates the settings for a given guild in the database.
 * @async
 * @param {object} guild - The guild object to update.
 * @param {object} data - The data to update for the guild.
 */
async function UpdateGuild(guild, data) {
    await repositories.guildsettings.update(data).where(eq(schema.guildsettings.guildId, guild.id));
}

/**
 * Toggles the response status for a given guild.
 * @async
 * @param {object} guild - The guild object to update.
 * @param {boolean} status - The response status to set.
 */
async function ToggleResponses(guild, status) {
    await UpdateGuild(guild, { responses: status });
    responses[guild.id] = status;
    return responses[guild.id];
}

/**
 * Sets or updates the prefix for a given guild.
 * @async
 * @param {object} guild - The guild object to update.
 * @param {string} prefix - The new prefix to set for the guild.
 */
async function TogglePrefix(guild, prefix) {
    await UpdateGuild(guild, { prefix: prefix });
    prefixes[guild.id] = prefix;
    return prefixes[guild.id];
}

/**
 * Sets or updates the personality for a given guild.
 * @async
 * @param {object} guild - The guild object to update.
 * @param {string} persona - The new personality string to set.
 */
async function SetPersonality(guild, persona) {
    await UpdateGuild(guild, { personality: persona });
    personality[guild.id] = persona;
    return personality[guild.id];
}

/**
 * Retrieves the prefix for a given guild.
 * @param {object} guild - The guild object to retrieve the prefix for.
 * @returns {string} The prefix for the guild.
 */
function GetPrefix(guildid) {
    if (prefixes[guildid] === undefined) {
        logger.warning(`Prefix not found in cache for guild ${guildid}, forcing it to the base prefix`);
        prefixes[guildid] = config.get("defaultPrefix");
        TogglePrefix({ id: guildid }, prefixes[guildid]).catch((error) => {
            logger.error(`Failed to set default prefix for guild ${guildid}: ${error.message}`);
            logger.warning("forced it in cache only");
        });
    }

    return prefixes[guildid];
}

/**
 * Retrieves the response status for a given guild.
 * @param {object} guild - The guild object to retrieve the response status for.
 * @returns {boolean} The response status for the guild.
 */
function GetResponses(guild) {
    return responses[guild.id];
}

/**
 * Retrieves the personality setting for a given guild.
 * @param {object} guild - The guild object to retrieve the personality for.
 * @returns {string} The personality setting for the guild.
 */
function GetPersonality(guild) {
    return personality[guild.id];
}

export {
    init,
    ToggleResponses,
    TogglePrefix,
    GetGuildSettings,
    AddGuildToDatabase,
    CheckIfGuildExists,
    SetActiveOrCreate,
    GetPrefix,
    GetResponses,
    SetPersonality,
    GetPersonality,
};