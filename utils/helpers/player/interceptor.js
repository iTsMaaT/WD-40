import logger from "#utils/log.js";

/**
 * Starts the stream interceptor (config discordPlayer.downloadStreams), which saved played tracks to ./downloads.
 *
 * discord-player v8 removed player.createStreamInterceptor(): Remedia now fetches most sources itself
 * (URLs and files never pass through the bot as a stream), so there is no stream to tee into the downloader.
 * Until this is ported (e.g. to a source plugin that downloads track URLs with downloader.js), it only warns.
 *
 * @param {import("discord-player").Player} player - The player instance.
 */
function startInterceptor(player) {
    logger.warning("[Interceptor] discordPlayer.downloadStreams is enabled, but stream downloading is not supported on discord-player v8 yet. Tracks will play without being downloaded.");
}

export { startInterceptor };
