const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const VIDEO_PATH = /^\/(?:shorts|live|embed|v)\/([\w-]{11})/;

/**
 * Rewrites a YouTube link to the form discord-player-youtubei understands. It only recognizes
 * www.youtube.com/watch?v= and youtu.be links, so YouTube Music, mobile, Shorts, live and embed links found
 * nothing, and playlist links (youtube.com/playlist?list=) weren't accepted either.
 *
 * - music.youtube.com/watch?v=ID&list=L, m.youtube.com/watch?v=ID → www.youtube.com/watch?v=ID(&list=L)
 * - youtube.com/shorts/ID, /live/ID, /embed/ID → www.youtube.com/watch?v=ID
 * - A video in a mix or radio (list=RD..., which YouTube Music adds to songs shared from a radio) → just the
 *   video: the extractor fails to load mixes, and they are endless anyway
 * - (music.)youtube.com/playlist?list=L → www.youtube.com/playlist?list=L
 *
 * Anything else (searches, youtu.be links, other sites) is returned as is.
 *
 * @param {string} query
 * @returns {string}
 */
function normalizeYoutubeUrl(query) {
    let url;
    try {
        url = new URL(query);
    } catch {
        return query;
    }
    if (!YOUTUBE_HOSTS.has(url.hostname)) return query;

    const list = url.searchParams.get("list");
    const isMix = list?.startsWith("RD");
    const videoId = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.match(VIDEO_PATH)?.[1];

    if (videoId) return `https://www.youtube.com/watch?v=${videoId}${list && !isMix ? `&list=${list}` : ""}`;
    if (url.pathname === "/playlist" && list) return `https://www.youtube.com/playlist?list=${list}`;
    return query;
}

/**
 * Whether the extractor can handle this (normalized) link, including playlist links its own check refuses
 * @param {string} query
 * @returns {boolean}
 */
function isYoutubePlaylistUrl(query) {
    return query.startsWith("https://www.youtube.com/playlist?list=");
}

export { normalizeYoutubeUrl, isYoutubePlaylistUrl };
