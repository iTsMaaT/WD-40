import { Readable } from "node:stream";
import { Constants, YTNodes } from "youtubei.js";
import { SabrStream } from "googlevideo/sabr-stream";
import { EnabledTrackTypes, buildSabrFormat } from "googlevideo/utils";
import { BotGuardSimplified } from "simple-ytdl-core";

/*
 * A copy of simple-ytdl-core's createSabrStream (1.2.4, used by discord-player-youtubei for its "sabr" stream
 * method) that fails early when YouTube doesn't accept the stream's proof of origin (PO) token.
 *
 * YouTube then answers "Stream protection attestation pending" on every request, sends about a minute of
 * audio, then nothing, until googlevideo aborts with "Stream stalled 3 times". As the stream did start, the
 * track played for a minute and failed, and the extractor's next stream method (yt-dlp) was never tried.
 * The pending status comes before any audio, so the stream is refused then, and the next method is used.
 */

/**
 * What the session is bound to: the DataSync ID when logged in, the visitor data otherwise
 * @param {import("youtubei.js").Innertube} innertube
 * @returns {Promise<string>}
 */
async function getSessionBinding(innertube) {
    const accountInfo = await innertube.account.getInfo().catch(() => null);
    return accountInfo?.contents?.contents[0]?.endpoint?.payload?.supportedTokens?.[2]?.datasyncIdToken?.datasyncIdToken
        ?? innertube.session.context.client.visitorData;
}

/**
 * @param {import("youtubei.js").Innertube} innertube
 * @param {string} videoId
 * @param {object} [reloadPlaybackContext]
 */
async function makePlayerRequest(innertube, videoId, reloadPlaybackContext) {
    const watchEndpoint = new YTNodes.NavigationEndpoint({ watchEndpoint: { videoId } });
    const extraArgs = {
        playbackContext: { contentPlaybackContext: { vis: 0, splay: false, signatureTimestamp: innertube.session.player?.signature_timestamp } },
        contentCheckOk: true,
        racyCheckOk: true,
        client: "WEB",
    };
    if (reloadPlaybackContext) extraArgs.playbackContext.reloadPlaybackContext = reloadPlaybackContext;
    return await watchEndpoint.call(innertube.actions, { ...extraArgs, parse: true });
}

/**
 * Streams a video's audio over SABR.
 * @param {import("youtubei.js").Innertube} innertube
 * @param {string} videoId
 * @param {{ fetch?: typeof fetch }} [options] fetch: what the media requests are made with (the default fetch otherwise)
 * @returns {Promise<Readable>}
 */
async function createSabrStream(innertube, videoId, { fetch: fetchFunction } = {}) {
    // As simple-ytdl-core does: the stream's token is bound to the video ID (a session bound one gets
    // "attestation pending"), and one bound to the session is created too
    const botguard = await BotGuardSimplified.create(innertube);
    const contentPoToken = await botguard.createBindingToken(videoId);
    await botguard.createBindingToken(await getSessionBinding(innertube));

    const playerResponse = await makePlayerRequest(innertube, videoId);
    const heartbeatParams = playerResponse.heartbeat_params;
    const serverAbrStreamingUrl = await innertube.session.player?.decipher(playerResponse.streaming_data?.server_abr_streaming_url);
    const videoPlaybackUstreamerConfig = playerResponse.player_config?.media_common_config.media_ustreamer_request_config?.video_playback_ustreamer_config;
    if (!videoPlaybackUstreamerConfig) throw new Error("ustreamerConfig not found");
    if (!serverAbrStreamingUrl) throw new Error("serverAbrStreamingUrl not found");
    const formats = playerResponse.streaming_data?.adaptive_formats.map(buildSabrFormat).filter((format) => format.isOriginal ?? true) || [];

    const sabrStream = new SabrStream({
        fetchFunction,
        formats,
        serverAbrStreamingUrl,
        videoPlaybackUstreamerConfig,
        poToken: contentPoToken,
        clientInfo: {
            clientName: parseInt(Constants.CLIENT_NAME_IDS[innertube.session.context.client.clientName]),
            clientVersion: innertube.session.context.client.clientVersion,
        },
        heartbeatParams: {
            heartbeatServerData: heartbeatParams?.heartbeat_server_data,
            heartbeatToken: heartbeatParams?.heartbeat_token,
            intervalMilliseconds: heartbeatParams?.interval_milliseconds,
        },
        callbacks: {
            // Live streams only (the bot streams audio of regular videos too, but a heartbeat costs nothing)
            onCheckHeartbeat: async (body) => {
                const response = await innertube.actions.execute("/player/heartbeat", { ...body, parse: true });
                if (!response.playability_status || !response.playability_status_memo) throw new Error("Invalid heartbeat response: missing playability_status");
                const liveStreamability = response.playability_status_memo?.getType(YTNodes.LiveStreamability).first();
                return {
                    status: response.playability_status.status,
                    displayEndscreen: !!liveStreamability?.display_endscreen,
                    offlineSlatePresent: !!liveStreamability?.offline_slate,
                    offlineSlateButtonsPresent: !!liveStreamability?.offline_slate?.action_buttons.length,
                    broadcastId: liveStreamability?.broadcast_id,
                    pollDelayMs: response.poll_delay_ms,
                };
            },
            // When YouTube asks for a new token. googlevideo wants the raw bytes here, hence the "unsafe" (not base64) one
            onMintPoToken: async () => (await BotGuardSimplified.create(innertube)).createUnsafeBindingToken(videoId),
            onReloadPlayerResponse: async (playbackContext) => {
                const reloaded = await makePlayerRequest(innertube, videoId, playbackContext);
                const url = await innertube.session.player?.decipher(reloaded.streaming_data?.server_abr_streaming_url);
                const config = reloaded.player_config?.media_common_config.media_ustreamer_request_config?.video_playback_ustreamer_config;
                if (!url || !config) throw new Error("Missing serverAbrStreamingUrl or videoPlaybackUstreamerConfig in reloaded player response");
                return { videoPlaybackUstreamerConfig: config, serverAbrStreamingUrl: url };
            },
        },
        videoId,
    });

    const { audioStream } = sabrStream.start({
        enabledTrackTypes: EnabledTrackTypes.AUDIO_ONLY,
        audioPreferences: { container: "mp4" },
        videoPreferences: {},
        isPostLiveDvr: !!playerResponse.video_details?.is_post_live_dvr,
    });

    // Status 2 is pending, 3 rejected. It comes before the audio of the same response
    let attestationFailed = false;
    sabrStream.on("streamProtectionStatusUpdate", ({ status }) => {
        if (status === 2 || status === 3) attestationFailed = true;
    });

    const reader = audioStream.getReader();
    let first = await reader.read();
    if (attestationFailed) {
        reader.cancel().catch(() => null);
        sabrStream.abort().catch(() => null);
        throw new Error("YouTube didn't accept the stream's PO token (stream protection attestation pending), it would stop after about a minute");
    }

    // Cancelling the stream has to stop the SABR download too
    return Readable.fromWeb(new ReadableStream({
        async pull(controller) {
            try {
                const { done, value } = first ?? await reader.read();
                first = null;
                if (done) controller.close();
                else controller.enqueue(value);
            } catch (error) {
                controller.error(error);
            }
        },
        cancel() {
            sabrStream.abort().catch(() => null);
        },
    }));
}

/**
 * Makes discord-player-youtubei use the SABR stream above for its "sabr" stream method. The other methods
 * are left to the extractor, which is given the stream order without "sabr" (so a refused SABR stream isn't
 * retried with its own).
 *
 * @template {typeof import("discord-player-youtubei").YoutubeExtractor} T
 * @param {T} Extractor
 * @param {string[]} streamOrder The configured stream methods, in order
 * @returns {T}
 */
function withCheckedSabr(Extractor, streamOrder) {
    const sabrIndex = streamOrder.indexOf("sabr");
    if (sabrIndex === -1) return Extractor;
    const before = streamOrder.slice(0, sabrIndex);
    const after = streamOrder.slice(sabrIndex + 1);

    // Computed name, so the class keeps the extractor's name (used in logs)
    return {
        [Extractor.name]: class extends Extractor {
            async activate() {
                // The extractor refuses an empty stream order, it just isn't used then
                const others = [...before, ...after];
                this.options ??= {};
                this.options.downloads ??= {};
                this.options.downloads.trialOrder = others.length ? others : ["yt-dlp"];
                await super.activate();
                const streamOthers = this._stream;

                this._stream = async (info) => {
                    // The extractor tries its methods in order, so only "before" or "after" is given to it at a time
                    if (before.length) {
                        const stream = await this.streamWith(streamOthers, info, before);
                        if (stream) return stream;
                    }
                    try {
                        const videoId = new URL(info.url).searchParams.get("v") ?? info.url.split("/").pop().split("?")[0];
                        this.context.player.debug("[YouTube]: Attempting to stream with SABR ...");
                        return await createSabrStream(this.innertube, videoId);
                    } catch (error) {
                        this.context.player.debug(`[YouTube]: SABR stream failed: ${error?.message ?? error}`);
                    }
                    return after.length ? await this.streamWith(streamOthers, info, after) : undefined;
                };
            }

            /**
             * Runs the extractor's own stream function with only these methods
             * @param {(info: object) => Promise<Readable | undefined>} streamOthers
             * @param {object} info
             * @param {string[]} methods
             */
            streamWith(streamOthers, info, methods) {
                // Read synchronously when the call starts, so concurrent streams don't see each other's order
                this.options.downloads.trialOrder = methods;
                return streamOthers(info);
            }
        },
    }[Extractor.name];
}

export { createSabrStream, withCheckedSabr };
