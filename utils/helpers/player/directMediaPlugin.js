import path from "node:path";
import { fileURLToPath } from "node:url";
import { definePlugin, Track } from "discord-player";

export const DIRECT_MEDIA_PLUGIN_ID = "wd40.direct-media";

/**
 * Turns a "file:" query into an absolute path
 * @param {string} query
 * @returns {string}
 */
function toFilePath(query) {
    if (/^file:\/\//i.test(query)) return fileURLToPath(query);
    return path.resolve(query.replace(/^file:/i, ""));
}

/**
 * Builds a readable title from a URL or file path (the file name without its extension)
 * @param {string} location
 * @returns {string}
 */
function titleFrom(location) {
    let name;
    try {
        name = decodeURIComponent(new URL(location).pathname.split("/").pop() || location);
    } catch {
        name = path.basename(location);
    }
    return name.replace(/\.[a-z0-9]{2,5}$/i, "") || "Unknown track";
}

/**
 * v8 source plugin for direct audio/video links (Discord attachments, radio streams, ...) and local files.
 * Replaces the v7 AttachmentExtractor: Remedia reads URLs and files itself, so the plugin only describes them.
 * It only answers when it is targeted explicitly (searchEngine: DIRECT_MEDIA_PLUGIN_ID) or for "file:" queries,
 * so normal searches keep going to the real extractors.
 */
export const directMediaPlugin = definePlugin({
    id: DIRECT_MEDIA_PLUGIN_ID,
    setup(ctx) {
        ctx.on("search.query.match", ({ query }) => /^file:/i.test(query) ? { score: 100 } : null);

        ctx.on("search.query.resolve", async ({ query, options }) => {
            const isFile = /^file:/i.test(query);
            if (!isFile && !/^https?:\/\//i.test(query)) return { playlist: null, tracks: [] };

            const location = isFile ? toFilePath(query) : query;
            let durationMs = 0;
            try {
                const info = await ctx.player.getRemedia().probe(isFile ? { file: location } : { url: location }, { timeoutMs: 10000 });
                durationMs = info.durationMs ?? 0;
            } catch {
                // Live streams and slow hosts can't always be probed, play them anyway
            }

            const track = new Track({
                title: titleFrom(location),
                url: isFile ? location : query,
                author: isFile ? "Local file" : new URL(query).hostname,
                duration: durationMs ? formatDuration(durationMs) : "0:00",
                durationMS: durationMs,
                source: "arbitrary",
                requestedBy: options?.requestedBy ?? null,
                live: !durationMs,
            });
            // Normally added by the plugin host, set here too so the embeds can always name the source
            track.sourceReference ??= { pluginId: DIRECT_MEDIA_PLUGIN_ID, data: { url: track.url } };
            return { playlist: null, tracks: [track] };
        });

        ctx.on("track.stream", ({ track }) => /^https?:\/\//i.test(track.url) ? { url: track.url } : { file: track.url });
    },
});

/**
 * @param {number} ms
 * @returns {string} h:mm:ss or m:ss
 */
function formatDuration(ms) {
    const total = Math.round(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
