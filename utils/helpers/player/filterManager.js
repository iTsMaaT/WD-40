/** @type {WeakMap<import("discord-player").GuildQueue, FilterManager>} */
const managers = new WeakMap();

/**
 * Keeps track of the custom FFmpeg filters (config discordPlayer.ffmpegFilters) enabled on a queue
 * and applies them as one raw filter graph through Remedia (queue.filters.setRaw).
 * Remedia applies a new graph at the next audio boundary without restarting the stream.
 */
class FilterManager {
    /**
     * @param {import("discord-player").GuildQueue} queue
     * @param {Record<string, string[]>} filters Filter name to FFmpeg filter list
     */
    constructor(queue, filters = {}) {
        this.queue = queue;
        this.filters = filters;
        /** @type {Map<string, string>} */
        this.enabledFilters = new Map();
    }

    _buildFilterChain() {
        return [...this.enabledFilters.values()].join(",");
    }

    isToggled(key) {
        return this.enabledFilters.has(key);
    }

    async toggle(key) {
        const { disabled } = await this.toggleMany([key]);
        return disabled.includes(key);
    }

    // Toggles several filters but only rebuilds the filter graph once
    async toggleMany(keys) {
        const uniqueKeys = [...new Set(keys)];
        for (const key of uniqueKeys)
            if (!Array.isArray(this.filters[key])) throw new Error(`Unknown audio filter: ${key}`);

        const previous = new Map(this.enabledFilters);
        const enabled = [];
        const disabled = [];
        for (const key of uniqueKeys) {
            if (this.enabledFilters.has(key)) {
                this.enabledFilters.delete(key);
                disabled.push(key);
            } else {
                this.enabledFilters.set(key, this.filters[key].join(","));
                enabled.push(key);
            }
        }

        try {
            await this._applyFilterChain();
        } catch (error) {
            // Remedia rejects invalid graphs and keeps the previous filters active
            this.enabledFilters = previous;
            throw error;
        }

        return { enabled, disabled };
    }

    async clear() {
        this.enabledFilters.clear();
        await this._applyFilterChain();
    }

    async _applyFilterChain() {
        await this.queue.filters.setRaw(this._buildFilterChain() || null);
    }

    get volume() {
        return Math.round(this.queue.node.volume);
    }

    getEnabled() {
        return [...this.enabledFilters.keys()];
    }
}

/**
 * Gets (or creates) the filter manager of a queue
 * @param {import("discord-player").GuildQueue} queue
 * @param {Record<string, string[]>} filters
 * @returns {FilterManager}
 */
function getFilterManager(queue, filters) {
    let manager = managers.get(queue);
    if (!manager) {
        manager = new FilterManager(queue, filters);
        managers.set(queue, manager);
    }
    return manager;
}

export { FilterManager, getFilterManager };
