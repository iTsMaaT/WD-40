import os from "node:os";
import { createHash } from "node:crypto";
import { GlobalFonts, createCanvas } from "@napi-rs/canvas";

export default {
    name: "test",
    description: "Test command",
    category: "fun",
    private: true,

    /**
     * Checks how @napi-rs/canvas renders text on this machine. YouTube's BotGuard (used for SABR stream PO tokens)
     * fingerprints canvas text, and a server without fonts draws none.
     *
     * @param {import("#utils/log.js")} logger The logger instance for logging errors and warnings
     * @param {import("discord.js").Client} client The Discord client instance
     * @param {import("discord.js").Message} message The message object that triggered the command
     * @param {string[]} args The command arguments
     * @param {Object} flags The command flags
     * @returns {Promise<void>}
     */
    async execute(logger, client, message, args, flags) {
        const families = GlobalFonts.families;
        const canvas = createCanvas(240, 60);
        const ctx = canvas.getContext("2d");
        ctx.font = "18px Arial";
        ctx.fillText("Cwm fjordbank glyphs vext quiz 😃", 4, 30);
        const hasText = ctx.getImageData(0, 0, 240, 60).data.some((value, i) => i % 4 === 3 && value > 0);
        const hash = createHash("sha1").update(canvas.toBuffer("image/png")).digest("hex").slice(0, 12);

        const lines = [
            `node ${process.version} ${os.platform()} ${os.release()}`,
            `font families: ${families.length} ${families.slice(0, 8).map((font) => font.family).join(", ")}`,
            `text drawn: ${hasText} | canvas hash: ${hash}`,
        ];
        logger.info(`[Test] ${lines.join(" / ")}`);
        await message.reply({
            content: "```\n" + lines.join("\n") + "\n```",
            files: [{ attachment: canvas.toBuffer("image/png"), name: "canvas.png" }],
        });
    },
};
