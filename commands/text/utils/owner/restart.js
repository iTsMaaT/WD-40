import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { fetchGlobalStats, requestLifecycle } from "#utils/sharding/shardUtils.js";

export default {
    name: "restart",
    description: "Restart the bot from discord",
    category: "owner",
    usage: {
        required: {
            "reason": "reason for restart",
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
        const server = process.env.SERVER;
        const { voiceConnections } = await fetchGlobalStats(client);

        const YesRestart = new ButtonBuilder()
            .setCustomId("yes")
            .setLabel("Yes")
            .setStyle(ButtonStyle.Success);

        const NoRestart = new ButtonBuilder()
            .setCustomId("no")
            .setLabel("No")
            .setStyle(ButtonStyle.Danger);

        const row = new ActionRowBuilder()
            .addComponents(YesRestart, NoRestart);

        const embed = {
            color: 0xffff00,
            description: `The bot is currently playing in **${voiceConnections}** VCs, are you sure you want to restart [**${server}**]?`,
            timestamp: new Date(),
        };

        const ConfirmationMessage = await message.reply({
            embeds: [embed],
            components: [row],
        });

        try {
            const interaction = await ConfirmationMessage.awaitMessageComponent({
                filter: (inter) => inter.user.id === message.author.id,
                time: 15000,
            });

            if (interaction.customId === "yes") {
                embed.description = "Restarting the bot...";
                embed.color = 0xff0000;
                await ConfirmationMessage.edit({ embeds: [embed], components: [row] });

                logger.warning("Restart requested from discord");

                setTimeout(() => requestLifecycle(client, "restart"), 3000);
            } else if (interaction.customId === "no") {
                embed.description = "Restart cancelled";
                embed.color = 0xffffff;
                row.components.forEach((component) => component.setDisabled(true));
                await ConfirmationMessage.edit({ embeds: [embed], components: [row] });
            }

            await interaction.update({ components: [row] });
        } catch (error) {
            row.components.forEach((component) => component.setDisabled(true));
            await ConfirmationMessage.edit({ components: [row], embeds: [embed] });
        }
    },
};
