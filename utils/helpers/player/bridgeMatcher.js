/**
 * Picks the search result that really is the track being bridged, instead of blindly taking the first one.
 *
 * Every extractor's own bridge() searches "title + artist" and streams result #1 without checking it, so a
 * remix, a cover or an unrelated song with a similar name gets played. Here the top results are scored on
 * duration, title and artist, and a bridge is only accepted when the best one scores high enough, otherwise
 * the next extractor gets to try.
 */

// Bracketed parts and suffixes that don't identify the song ("(Official Video)", "[Lyrics]", "- Topic", ...)
const NOISE_PATTERN = /[([][^)\]]*\b(official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|remaster(ed)?|mv|m\/v|explicit|clean)\b[^)\]]*[)\]]/gi;
const FEATURING_PATTERN = /[([]?\s*\b(feat|ft|featuring|with)\b\.?[^)\]]*[)\]]?/gi;

// Versions that are a different recording; penalised when the candidate has them and the original doesn't
const VERSION_WORDS = ["live", "remix", "cover", "karaoke", "instrumental", "acoustic", "slowed", "sped", "nightcore", "reverb", "8d", "edit", "mashup", "extended", "piano", "orchestral"];

/**
 * Lowercases, strips accents and punctuation, and splits into words.
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
    return String(text ?? "")
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .split(" ")
        .filter(Boolean);
}

/**
 * Removes the parts of a title that don't identify the song.
 * @param {string} title
 * @returns {string}
 */
function cleanTitle(title) {
    return String(title ?? "").replace(NOISE_PATTERN, " ").replace(FEATURING_PATTERN, " ").replace(/\s+/g, " ").trim();
}

/**
 * The artist names of a track (v8 tracks have a list of { name }, older ones a string).
 * @param {import("discord-player").Track} track
 * @returns {string[]}
 */
function authorNames(track) {
    const author = track?.author;
    if (Array.isArray(author)) return author.map((a) => (typeof a === "string" ? a : a?.name)).filter(Boolean);
    return author ? [String(author)] : [];
}

/**
 * Builds the search used to find a track on another source: its main artist and its cleaned-up title.
 * @param {import("discord-player").Track} track
 * @returns {string}
 */
function buildBridgeQuery(track) {
    const title = cleanTitle(track.cleanTitle || track.title) || track.title;
    const artist = authorNames(track)[0];
    // YouTube channel names like "RickAstleyVEVO" / "Artist - Topic" are noise when the title already names the artist
    if (!artist || track.source === "youtube") return title;
    return `${artist} ${title}`;
}

/**
 * How well a candidate matches the original track, from 0 to 1.
 * @param {import("discord-player").Track} original
 * @param {import("discord-player").Track} candidate
 * @returns {{ score: number, reason: string }}
 */
function scoreCandidate(original, candidate) {
    const originalTitle = tokenize(cleanTitle(original.cleanTitle || original.title));
    const originalTitleRaw = new Set(tokenize(original.title));
    const candidateWords = new Set([...tokenize(candidate.title), ...authorNames(candidate).flatMap(tokenize)]);

    // Title: share of the original title's words found in the candidate's title or artist
    const titleScore = originalTitle.length ? originalTitle.filter((w) => candidateWords.has(w)).length / originalTitle.length : 0;

    // Artist: one of the original artists fully present (YouTube often has the artist in the title, not the channel)
    const artists = authorNames(original).map(tokenize).filter((words) => words.length);
    const artistScore = !artists.length ? 0.5 : artists.some((words) => words.every((w) => candidateWords.has(w))) ? 1 : 0;

    // Duration: the strongest signal when both are known; far off means another recording
    const a = original.durationMS, b = candidate.durationMS;
    let durationScore = 0.5;
    if (a > 0 && b > 0) {
        const diff = Math.abs(a - b);
        if (diff > Math.max(30_000, a * 0.15)) return { score: 0, reason: `duration off by ${Math.round(diff / 1000)}s` };
        durationScore = diff <= 3_000 ? 1 : diff <= 10_000 ? 0.7 : 0.3;
    }

    // Different versions (remix, live, ...) the original isn't
    const versionPenalty = VERSION_WORDS.filter((w) => candidateWords.has(w) && !originalTitleRaw.has(w)).length * 0.15;

    const score = Math.max(0, 0.45 * titleScore + 0.25 * artistScore + 0.30 * durationScore - versionPenalty);
    return { score, reason: `title ${titleScore.toFixed(2)}, artist ${artistScore}, duration ${durationScore}${versionPenalty ? `, version -${versionPenalty.toFixed(2)}` : ""}` };
}

/**
 * Scores the candidates and returns the best one (compare its score to the minimum to accept it).
 * @param {import("discord-player").Track} original
 * @param {import("discord-player").Track[]} candidates
 * @returns {{ track: import("discord-player").Track, score: number, reason: string } | null} null when there are no candidates
 */
function pickBestMatch(original, candidates) {
    let best = null;
    for (const candidate of candidates ?? []) {
        if (!candidate || candidate.live) continue;
        const { score, reason } = scoreCandidate(original, candidate);
        if (!best || score > best.score) best = { track: candidate, score, reason };
    }
    return best;
}

export { buildBridgeQuery, scoreCandidate, pickBestMatch, authorNames };
