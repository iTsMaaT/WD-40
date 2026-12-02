import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";

/**
 * Asynchronously load JavaScript files from a folder (recursive)
 *
 * @param {string} folder The folder to load files from
 * @param {Function} callback The callback function (can be async)
 *
 * @returns {Promise<void>}
 */
export default async function loadFiles(folder, callback) {
    const commandFiles = await fs.readdir(folder);

    while (commandFiles.length > 0) {
        const file = commandFiles.shift();
        const fullPath = path.join(folder, file);
        const absolutePath = path.resolve(fullPath);

        const stat = await fs.lstat(absolutePath);
        if (stat.isDirectory()) {
            const newFiles = await fs.readdir(absolutePath);
            newFiles.forEach(f => commandFiles.push(path.join(file, f)));
        } else if (file.endsWith(".js")) {
            try {
                const loaded = (await import(pathToFileURL(absolutePath).href)).default;
                if (!loaded) throw new Error("Module has no default export");
                loaded.filePath = absolutePath;

                if (loaded.loadFileIgnore) continue;
                await callback(loaded, file);
            } catch (err) {
                console.error(`Failed to load ${absolutePath}:`, err);
            }
        }
    }
}
