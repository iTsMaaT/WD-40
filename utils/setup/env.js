// Must be the first import of the entry point: ES modules evaluate their imports
// before the importing module's body, so anything reading process.env at load
// time (config, database manager, ...) needs the .env file loaded beforehand.
import dotenv from "dotenv";
import * as Sentry from "@sentry/node";
import packageJson from "#root/package.json" with { type: "json" };

dotenv.config({ quiet: true });

// YouTube's BotGuard reads the time zone, and doesn't accept attestations made with a UTC offset of 0
// (UTC, GMT, London in winter...): SABR streams then get "attestation pending" and stop after about a minute.
// Servers usually run in UTC (Pterodactyl sets TZ=UTC), so another zone is used then: BOT_TIMEZONE from .env,
// America/Toronto otherwise. Node applies the change right away (shard processes inherit it, worker threads share it).
if (new Date().getTimezoneOffset() === 0) process.env.TZ = process.env.BOT_TIMEZONE || "America/Toronto";

if (process.env.SERVER == "prod" && process.env.SENTRY_DSN) {
    const packageJSONVersion = packageJson.version.split(".");
    Sentry.init({
        dsn: process.env.SENTRY_DSN,
        release: packageJSONVersion,
    });
}
