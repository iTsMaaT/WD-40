import { PresenceUpdateStatus } from "discord.js";
import { broadcastEval } from "#utils/sharding/shardUtils.js";

export default {
    name: "status",
    description: "Changes the bot's activity status",
    category: "owner",
    usage: {
        required: {
            "status": "status to change to",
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
        let status;
        switch (args[0]) {
            case "donotdisturb":
            case "dnd":
            case "red":
                status = PresenceUpdateStatus.DoNotDisturb;
                break;
            case "invisible":
            case "grey":
            case "gray":
            case "offline":
                status = PresenceUpdateStatus.Invisible;
                break;
            case "idle":
            case "yellow":
                status = PresenceUpdateStatus.Idle;
                break;
            case "online" :
            case "green":
            case "available":
            default :
                status = PresenceUpdateStatus.Online;
        }
        // Presence is per shard connection: apply it on every shard
        await broadcastEval(client, (c, s) => {
            c.user.setPresence({ status: s });
            return true;
        }, status);
        await message.reply("Status changed to: " + (args[0] ?? "Online"));
    },
};