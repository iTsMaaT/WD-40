import { extractMessageInfo } from "#functions/discordFunctions.js";
import embedGenerator from "#utils/helpers/embedGenerator.js";
import { resolveChannel } from "#utils/sharding/shardUtils.js";

export default {
    name: "sudo",
    description: "Make the bot send a custom message / reply",
    category: "owner",
    usage: {
        required: {
            "link": "link to the message to send",
            "message": "message to send",
        },
        optional: {
            "send|s": {
                hasValue: false,
                description: "Type of action to perform",
            },
            "reply|r": {
                hasValue: false,
                description: "Replies to a message",
            },
            "dm|d": {
                hasValue: false,
                description: "DMs a specific user",
            },
            "emote|e": {
                hasValue: false,
                description: "Reacts to a message with letters from a string",
            },
            "clear|c": {
                hasValue: false,
                description: "Clears all reactions from a message",
            }, 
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
        try {
            const messageLink = args.shift();
            const sudoMessage = args.join(" ");

            if (!flags["send|s"] && !flags["reply|r"] && !flags["emote|e"] && !flags["clear|c"] && !flags["dm|d"]) {
                await message.reply({ embeds: [embedGenerator.error({ title: "Missing parameter", description: "You must specify a parameter" })] });
                return;
            }

            let guildID;
            let channelID;
            let messageID;
            if (!flags["dm|d"])
                ({ guildId: guildID, channelId: channelID, messageId: messageID } = extractMessageInfo(messageLink));

            // The channel may belong to another shard's guild
            const channel = channelID ? await resolveChannel(client, channelID) : null;
            if (channelID && !channel) throw new Error(`Channel ${channelID} not found`);

            if (flags["send|s"]) {
                await channel.send(sudoMessage);
                await message.reply({ embeds: [embedGenerator.success("Send sudo successful.")] });
                logger.info(`Sudo -s used by ${message.author.displayName} (${message.author.id}) in <#${channelID}>, Message content : ${sudoMessage}`);
            }
        
            if (flags["reply|r"]) {
                const toReply = await channel.messages.fetch({ cache: false, message: messageID });
                await toReply.reply(sudoMessage);
                await message.reply({ embeds: [embedGenerator.success("Reply sudo successful.")] });
                logger.info(`Sudo -r used by ${message.author.displayName} (${message.author.id}) in <#${channelID}>, Message content : ${sudoMessage}`);
            }

            if (flags["emote|e"]) {
                const sudoMessageNoSpace = sudoMessage.replace(/\s/g, "").toUpperCase();
                const toReply = await channel.messages.fetch({ cache: false, message: messageID });
                for (let i = 0; i < sudoMessageNoSpace.length; i++) {
                    if (sudoMessageNoSpace[i] === " ") continue;
                    const letter = sudoMessageNoSpace[i];
                    await toReply.react(String.fromCodePoint(letter.codePointAt(0) - 65 + 0x1f1e6)).catch(() => null);
                }
                await message.reply({ embeds: [embedGenerator.success("Emote sudo successful.")] });
                logger.info(`Sudo -e used by ${message.author.displayName} (${message.author.id}) in <#${channelID}>, Message content : ${sudoMessage}`);
            }

            if (flags["clear|c"]) {
                const toReply = await channel.messages.fetch({ cache: false, message: messageID });
                toReply.reactions.removeAll();
                await message.reply({ embeds: [embedGenerator.success("Emote sudo successful.")] });
                logger.info(`Sudo -c used by ${message.author.displayName} (${message.author.id}) in <#${channelID}>, Message content : ${sudoMessage}`);
            }

            if (flags["dm|d"]) {
                const UserID = messageLink;
                client.users.send(UserID, sudoMessage);
                await message.reply({ embeds: [embedGenerator.success("DM sudo successful.")] });
                logger.info(`Sudo -dm used by ${message.author.displayName} (${message.author.id}) to <@${UserID}>, Message content : ${sudoMessage}`);
            }
        } catch (err) {
            logger.error(err);
            await message.reply({ embeds: [embedGenerator.error({ title: "Something went wrong", description: `\`\`\`\n${err}\`\`\`` })] });
        }
    },
};
