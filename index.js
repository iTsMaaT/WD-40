// Shard manager entry point: spawns one bot.js process per shard and supervises them.
//
// Import order matters: env must load before anything reads process.env,
// and the console override must be installed before the rest logs anything.
import "#utils/setup/env.js";
import "#utils/setup/console.js";
import logger from "#utils/log.js";
// Instantiating the database manager here runs the migrations once, before any shard starts
import DB from "#utils/db/databaseManager.js";

import path from "path";
import { ShardingManager } from "discord.js";
import loadFiles from "#utils/helpers/loadFiles.js";
import { IPC } from "#utils/sharding/shardUtils.js";

// Validators run once here instead of once per shard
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

const token = process.env.SERVER === "dev" && process.env.DEV_TOKEN ? process.env.DEV_TOKEN : process.env.TOKEN;
// "auto" asks Discord for the recommended shard count
const totalShards = process.env.TOTAL_SHARDS && process.env.TOTAL_SHARDS !== "auto" ? Number(process.env.TOTAL_SHARDS) : "auto";
// Time a shard gets to load everything and connect before the spawn is considered failed
const shardReadyTimeout = Number(process.env.SHARD_READY_TIMEOUT) || 180_000;

const manager = new ShardingManager(path.resolve(import.meta.dirname, "bot.js"), {
    token,
    totalShards,
    mode: "process",
    respawn: true,
    // Forward node flags (--openssl-legacy-provider, ...) to the shard processes
    execArgv: process.execArgv,
});

let stopping = false;

/**
 * Answers a shard's local AI prompt. The model is loaded here, once for every shard,
 * on the first request (node-llama-cpp is only imported then).
 * @param {import("discord.js").Shard} shard
 * @param {{ id: number, question: string, systemPrompt: string, history: object[], options: object }} request
 * @returns {Promise<void>}
 */
async function handleAIRequest(shard, request) {
    let reply;
    try {
        const { askLocalAIHere } = await import("#utils/helpers/askLocalAI.js");
        const response = await askLocalAIHere(request.question, request.systemPrompt, request.history, request.options);
        reply = { type: IPC.AI_RESPONSE, id: request.id, response };
    } catch (error) {
        reply = { type: IPC.AI_RESPONSE, id: request.id, error: error?.message ?? String(error) };
    }

    // The shard may have died (and been respawned) while the model was generating
    try {
        await shard.send(reply);
    } catch {
        logger.warning(`Couldn't send a local AI response to shard ${shard.id}`);
    }
}

/**
 * Stops every shard, then the manager.
 * @param {number} code The exit code (1 lets the process supervisor restart the bot)
 * @param {string} reason
 */
function stopAll(code, reason) {
    if (stopping) return;
    stopping = true;
    manager.respawn = false;
    logger.warning(`${reason}, stopping ${manager.shards.size} shard(s)...`);

    for (const shard of manager.shards.values()) {
        try {
            shard.kill();
        } catch (error) {
            logger.error(`Failed to kill shard ${shard.id}: ${error.message}`);
        }
    }

    DB.close();
    process.exit(code);
}

manager.on("shardCreate", (shard) => {
    logger.info(`Launching shard ${shard.id + 1}/${manager.totalShards}...`);

    shard.on("ready", () => logger.info(`Shard ${shard.id} is ready`));
    shard.on("disconnect", () => logger.warning(`Shard ${shard.id} disconnected`));
    shard.on("reconnecting", () => logger.warning(`Shard ${shard.id} is reconnecting`));
    shard.on("death", (child) => {
        if (stopping) return;
        logger.severe(`Shard ${shard.id} died (exit code ${child.exitCode ?? "unknown"}), respawning...`);
    });

    shard.on("message", (message) => {
        if (message?.type === IPC.RESTART) stopAll(1, `Restart requested from shard ${shard.id}`);
        else if (message?.type === IPC.SHUTDOWN) stopAll(0, `Shutdown requested from shard ${shard.id}`);
        else if (message?.type === IPC.AI_REQUEST) handleAIRequest(shard, message);
    });
});

process.on("SIGINT", () => stopAll(1, "SIGINT received"));
process.on("SIGTERM", () => stopAll(1, "SIGTERM received"));
process.on("uncaughtException", (error) => {
    logger.event("Uncaught Exception (manager):");
    logger.severe(error);
});
process.on("unhandledRejection", (error) => {
    logger.event("Unhandled Promise Rejection (manager):");
    logger.severe(error);
});

// Console: the manager owns stdin and forwards commands to the shards
const consoleCommandNames = new Set(["restart", "shutdown", "shards"]);
await loadFiles("./events/console/", (event) => consoleCommandNames.add(event.name));

// Commands that change per-process state, so every shard must receive them
const broadcastConsoleCommands = new Set(["logs"]);

/**
 * Prints the status of every shard.
 * @returns {Promise<void>}
 */
async function printShards() {
    let pings = [];
    try {
        pings = await manager.fetchClientValues("ws.ping");
    } catch {
        // Some shards are still spawning
    }
    const lines = [...manager.shards.values()].map((shard, index) =>
        `- Shard ${shard.id}: ${shard.ready ? "ready" : "not ready"}, pid ${shard.process?.pid ?? "N/A"}, ping ${pings[index] ?? "N/A"}ms`);
    console.logger(`Shards (${manager.shards.size}/${manager.totalShards}):\n${lines.join("\n")}`);
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", async (input) => {
    let trimmedInput = input.trim();
    process.stdout.write(trimmedInput + "\n");

    // Optional target prefix: "@1 profile" runs on shard 1, "@all logs error" on every shard
    let target = null;
    const targetMatch = trimmedInput.match(/^@(\d+|all)\s+(.*)$/i);
    if (targetMatch) {
        target = targetMatch[1].toLowerCase();
        trimmedInput = targetMatch[2].trim();
    }

    const commandName = trimmedInput.split(/ +/)[0].toLowerCase();
    if (!consoleCommandNames.has(commandName)) return;

    process.stdout.write("\u001b[1A\u001b[2K");
    await console.logger(`
    ---------------------------
    Executing [${trimmedInput}]
    by        [CONSOLE]${target ? `\non        [SHARD ${target.toUpperCase()}]` : ""}
    ---------------------------`
        .replace(/^\s+/gm, ""));

    if (commandName === "restart") return stopAll(1, "Restart requested from the console");
    if (commandName === "shutdown") return stopAll(0, "Shutdown requested from the console");
    if (commandName === "shards") return printShards();

    if (broadcastConsoleCommands.has(commandName)) {
        target = "all";
        // The manager's own logger too
        if (commandName === "logs") {
            const mode = trimmedInput.split(/ +/)[1]?.toLowerCase();
            if (["all", "error"].includes(mode)) logger.setConsoleLogMode(mode);
        }
    }

    const shards = target === "all"
        ? [...manager.shards.values()]
        : [manager.shards.get(Number(target ?? 0))].filter(Boolean);
    if (!shards.length) return logger.warning(`Shard ${target} does not exist`);

    for (const shard of shards) {
        try {
            await shard.send({ type: IPC.CONSOLE, input: trimmedInput });
        } catch (error) {
            logger.error(`Failed to send console command to shard ${shard.id}: ${error.message}`);
        }
    }
});

try {
    await manager.spawn({ timeout: shardReadyTimeout });
    logger.info(`All ${manager.totalShards} shard(s) spawned`);
} catch (error) {
    logger.severe("Failed to spawn shards:");
    logger.severe(error);
    stopAll(1, "Shard spawn failure");
}
