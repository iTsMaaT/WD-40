// Shard process entry point, spawned by the ShardingManager in index.js (one process per shard).
// It can also run standalone with `node bot.js`, in which case discord.js shards internally.
//
// Import order matters: env must load before anything reads process.env,
// and the console override must be installed before the rest logs anything.
import "#utils/setup/env.js";
import "#utils/setup/console.js";
import logger from "#utils/log.js";

import { Collection } from "discord.js";
import { CronJob } from "cron";
import { getPermissionArrayNames } from "#functions/discordFunctions.js";
import config from "#utils/config/configUtils.js";
import { client } from "#utils/client.js";
import { registerExtractors, initPlayer, reload } from "#root/utils/helpers/player/registerExtractors.js";
import loadFiles from "#utils/helpers/loadFiles.js";
import { IPC, applyConfigOperation, isSharded, isPrimaryShard } from "#utils/sharding/shardUtils.js";

// The manager already ran the validators once for every shard
if (!isSharded(client)) {
    await loadFiles("./utils/validators/", async (validator) => {
        if (!validator.execute) {
            logger.severe(`Validator [${validator.filePath}] is missing an execute function`);
            process.exit(0);
        }

        try {
            await validator.execute();
        } catch (error) {
            logger.severe(`Validator [${validator.filePath}] failed to execute`);
            logger.error(error);
            process.exit(0);
        }
    });
}

const player = await initPlayer(client);
await registerExtractors(player);
// Exposed on the client so cross-shard broadcastEval calls can reach the player
client.player = player;
client.reloadPlayer = () => reload(player);
// Exposed on the client so other shards can sync in-memory config changes (see syncConfig)
client.applyConfigOperation = applyConfigOperation;

console.log(`Daily reregistering ${config.get("discordPlayer")?.dailyReregister ? "enabled" : "disabled"}`);
new CronJob(config.get("cronJobs").dailyReregister, async () => {
    if (config.get("discordPlayer")?.dailyReregister) await reload(player);
}, null, true, config.get("timeZone"));

global.wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Add array.equals()
Array.prototype.equals = function(otherArray) {
    return this.length === otherArray.length && this.every((value, index) => value === otherArray[index]);
};

// Add array.shuffle()
Array.prototype.shuffle = function() {
    for (let i = this.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this[i], this[j]] = [this[j], this[i]];
    }
    return this;
};

console.log("Variables loaded");

// Collections creation
client.commands = new Collection();
client.slashcommands = new Collection();
client.contextcommands = new Collection();
client.consoleCommands = new Collection();
client.TextCooldowns = new Map();
client.SlashCooldowns = new Map();
const permissionBitFields = [];

// Slash command handler
client.discoveredCommands = [];
await loadFiles("./commands/slash/", (slashcommand, fileName) => {
    if ("name" in slashcommand && "execute" in slashcommand && "description" in slashcommand) {
        if (client.slashcommands.get(slashcommand.name)) throw new Error(`Slash command or alias [${slashcommand.name}] already exists`);
        client.slashcommands.set(slashcommand.name, slashcommand);
        client.discoveredCommands.push(slashcommand);
    } else {
        logger.error(`[WARNING] The (/) command ${fileName} is missing a required "name", "execute", or "type" property.`);
    }
});

// Text command handler
await loadFiles("./commands/text/", (command) => {
    try {
        if (command.description.length > 100) throw new Error(`Text command [${command.name}] description is too long (${command.description.length} characters, max 100)\n${command.filePath}`);
        command.isAlias = false;
        command.lastExecutionTime = 1000;
        if (client.commands.get(command.name)) throw new Error(`Text command [${command.name}] already exists\n${command.filePath}`);
        client.commands.set(command.name, command);
        if (!command.cooldown) command.cooldown = config.get("baseCommandCooldown") || 3000;

        if (command.aliases && Array.isArray(command.aliases)) {
            command.isAlias = true;
            command.aliases.forEach(alias => {
                if (client.commands.get(alias)) throw new Error(`Text command alias [${alias}] already exists\n${command.filePath}`);
                client.commands.set(alias, command);
            });
        }
    } catch (error) {
        logger.error(`Failed to load text command [${command.name}]: ${error.message}`);
        process.exit(0);
    }

    if (command.permissions) permissionBitFields.push(...command.permissions);
});

// Only print once, not once per shard
if (isPrimaryShard(client)) {
    console.logger([
        "--------------------------------------------------",
        "Required permissions:",
        "--------------------------------------------------",
        `${getPermissionArrayNames(permissionBitFields).join("\n")}`,
        "--------------------------------------------------",
    ].join("\n"));
}

// Context menu command handler
await loadFiles("./commands/context/", (contextcommand, fileName) => {
    if ("name" in contextcommand && "execute" in contextcommand && "type" in contextcommand) {
        if (client.contextcommands.get(contextcommand.name)) throw new Error(`Context command or alias [${contextcommand.name}] already exists`);
        client.contextcommands.set(contextcommand.name, contextcommand);
        client.discoveredCommands.push(contextcommand);
    } else {
        logger.error(`[WARNING] The (ctx) command ${fileName} is missing a required "name", "execute", or "type" property.`);
    }
});

// Event handler
await loadFiles("./events/client/", (event) => {
    if (event.once) {
        client.once(event.name, async (...args) => {
            if (event.log) logger.event(`Event: [${event.name}] fired.`);
            await event.execute(client, logger, ...args);
        });
    } else {
        client.on(event.name, async (...args) => {
            if (event.log) logger.event(`Event: [${event.name}] fired.`);
            await event.execute(client, logger, ...args);
        });
    }
});

await loadFiles("./events/process/", (event) => {
    process.on(event.name, async (...args) => {
        if (event.log) logger.event(`Event: [${event.name}] fired.`);
        await event.execute(client, logger, ...args);
    });
});

await loadFiles("./events/rest/", (event) => {
    client.rest.on(event.name, async (...args) => {
        if (event.log) logger.event(`Event: [${event.name}] fired.`);
        await event.execute(client, logger, ...args);
    });
});

await loadFiles("./events/player/", (event) => {
    player.on(event.name, async (...args) => {
        if (event.log) logger.event(`Event: [${event.name}] fired.`);
        await event.execute(client, logger, ...args);
    });
});

await loadFiles("./events/playerEvents/", (event) => {
    player.events.on(event.name, async (...args) => {
        if (event.log) logger.event(`Event: [${event.name}] fired.`);
        await event.execute(client, logger, ...args);
    });
});

await loadFiles("./events/console/", (event) => {
    if (client.consoleCommands.get(event.name)) throw new Error(`Command or alias [${event.name}] already exists`);
    client.consoleCommands.set(event.name, event);
});

/**
 * Runs a console command line in this process.
 * @param {string} input The raw command line
 * @returns {Promise<void>}
 */
async function runConsoleCommand(input) {
    const args = input.trim().split(/ +/);
    const commandName = args.shift().toLowerCase();
    const command = client.consoleCommands.get(commandName);
    if (!command) return;
    await command.execute(client, logger, args);
}

if (isSharded(client)) {
    // The manager owns stdin and forwards console commands over IPC
    process.on("message", async (message) => {
        if (message?.type !== IPC.CONSOLE) return;
        try {
            await runConsoleCommand(message.input);
        } catch (error) {
            logger.error(error);
        }
    });

    // The manager died: don't stay around as an orphaned process
    process.on("disconnect", () => process.exit(0));
} else {
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", async (input) => {
        const trimmedInput = input.trim();
        process.stdout.write(trimmedInput + "\n");
        if (!client.consoleCommands.has(trimmedInput.split(/ +/)[0].toLowerCase())) return;

        process.stdout.write("\u001b[1A\u001b[2K");
        await console.logger(`
        ---------------------------
        Executing [${trimmedInput}]
        by        [CONSOLE]
        ---------------------------`
            .replace(/^\s+/gm, ""));

        await runConsoleCommand(trimmedInput);
    });
}

// Logins with the token
await client.login(process.env.SERVER === "dev" && process.env.DEV_TOKEN ? process.env.DEV_TOKEN : process.env.TOKEN);
