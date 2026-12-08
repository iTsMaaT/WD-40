<h1 align="center">
    <br>
    WD-40 Discord Bot
    <br><br>
</h1>

<p align="center">
    <a href="https://discord.com/oauth2/authorize?client_id=1036485458827415633"><img src="https://img.shields.io/badge/Discord-%235865F2.svg?style=for-the-badge&label=Add%20bot&labelColor=1b1c1d&logo=discord&logoColor=white&color=4c73df" alt="Add WD-40 Discord bot"></a>&nbsp;
    <a href="https://discord.gg/pqKE2QZrFM"><img src="https://img.shields.io/badge/Discord-%235865F2.svg?style=for-the-badge&label=Support%20Server&labelColor=1b1c1d&logo=discord&logoColor=white&color=4c73df" alt="Discord support server"></a>&nbsp;
    <a href="https://github.com/iTsMaaT/WD-40/blob/develop/LICENSE"><img src="https://img.shields.io/github/license/iTsMaaT/WD-40?style=for-the-badge&label=License&labelColor=1b1c1d&logo=github&logoColor=white&color=4c73df" alt="WD-40 bot license"></a>
    <br>
</p>

<br>

## Table of Contents

- [Features](#features)
- [Adding to your server](#adding-to-your-server)
- [Self-hosting](#self-hosting)
- [Running the bot](#running-the-bot)
- [Database](#database)
- [Help and support](#help-and-support)

[![JavaScript][JavaScript-Badge]][JavaScript-Url]

# Features

- Music playback from multiple sources (Spotify, Deezer, Youtube, and more)
- Text manipulation commands
- Fun games (Blackjack, Hangman, etc.)
- Auto-reactions and auto-responses
- Reddit integration
- AI features with Gemini
- Moderation tools
- Customizable per server

# Adding to your server

1. You can follow this [link](https://discord.com/oauth2/authorize?client_id=1036485458827415633) to add the bot to your server.
2. The base prefix for text commands will be `>`
3. You can execute the `/help` command (or `>help`) to get a list of all commands.
4. Profit! If any issues arise, feel free to join the [support server](https://discord.gg/pqKE2QZrFM) and ask for help.
5. Alternatively, you can execute the `/suggestion` command (or `>suggestion`) to suggest a feature or a bug fix.

# Self-hosting

Good luck. 

1. Add a bot app in the [Discord Developer Portal](https://discord.com/developers/applications) and get the token and client ID.
    - Installation Contexts: Guild Install
    - Install Link: Discord Provided Link
    - Scopes: applications.commands, bot
    - Permissions: Add Reactions, Connect, Create Expressions, Create Instant Invites, Deafen Members, Embed Links, Manage Expressions, Manage Messages, Manage Webhooks, Move Members, Mute Members, Send Messages, Speak, Use External Emojis, Use External Stickers, View Audit Log, View Channels.
2. Make sure to enable all privileged intents in the bot app if you want full functionality.
3. Install [Node.js](https://nodejs.org/en/download/) >v22.22.X LTS and latest version of [FFmpeg](https://ffmpeg.org/download.html).
4. Clone this repository (make sure to be on the production branch) and run `npm install` (use `npm install --legacy-peer-deps` if errors occur).
5. Create a `.env` file in the root directory with your bot token and client ID. `.env.example_full` lists every variable, and the table below explains them.
6. Set up the [database](#database) (optional).
7. [Start the bot](#running-the-bot).

| Variable | Description |
| - | - |
| | |
| Required | - |
| TOKEN | The bot token, which you can get from the [Discord Developer Portal](https://discord.com/developers/applications). |
| CLIENT_ID | The client ID of the bot, which you can get from the [Discord Developer Portal](https://discord.com/developers/applications). |
| SERVER | Either `prod` or `dev`, will make the bot only react to its owner on dev. |
| OWNER_ID | The ID of the owner of the bot. |
| | |
| Optional | - |
| DEV_TOKEN | The development bot token, which you can get from the [Discord Developer Portal](https://discord.com/developers/applications). |
| CONFIG_FILEPATH | Override the default config file path. You can use `@root` to refer to the root directory of the project. |
| GEMINI_API_KEY | The token for the Gemini AI API, which you can get from the [Gemini API](https://ai.google.dev/gemini-api/docs) website. |
| PTERODACTYL_API_KEY | If hosting on Pterodactyl, the API key for your panel. |
| PTERODACTYL_URL | The URL for your panel. |
| PTERODACTYL_SERVER_ID | The ID of the server on your panel. |
| VIRUS_TOTAL_API_KEY | The API key for the VirusTotal API, which you can get from the [VirusTotal](https://www.virustotal.com/) website. |
| STEAM_API_KEY | The API key for the Steam API, which you can get from the [Steam](https://steamcommunity.com/dev) website. |
| REDDIT_CLIENT_SECRET | The client secret for the Reddit API, which you can get from the [Reddit](https://www.reddit.com/prefs/apps) website. |
| REDDIT_CLIENT_ID | The client ID for the Reddit API, which you can get from the [Reddit](https://www.reddit.com/prefs/apps) website. |
| REDDIT_REFRESH_TOKEN | The refresh token for the Reddit API, which you can get from the [Reddit](https://www.reddit.com/prefs/apps) website. |
| REDDIT_USERNAME | Your Reddit username, sent in the User-Agent of Reddit API requests. |
| YOUTUBE_COOKIE | A YouTube session cookie. It is recommended to get it from an alt account in an incognito tab. |
| YOUTUBE_NETSCAPE_COOKIES_B64 | Your YouTube cookies exported as a Netscape `cookies.txt` file, then base64-encoded. |
| DEEZER_MASTER_KEY | The master key for the Deezer API. |
| DEEZER_ARL_COOKIE | Your deezer cookie. |
| DATABASE_URL | The URL for the database, to create the DB, please refer to [DATABASE](#database) below. |
| SENTRY_DSN | Sentry DSN to enable Sentry logging of ERROR/SEVERE/WARNING |
| SPOTIFY_CLIENT_ID | Your Spotify's app client ID. |
| SPOTIFY_CLIENT_SECRET | Your Spotify app's client secret. |
| TOTAL_SHARDS | Number of shards to spawn. Defaults to `auto`, which uses the count Discord recommends. |
| SHARD_READY_TIMEOUT | Milliseconds a shard gets to load and connect before its spawn is considered failed. Defaults to `180000`. |
| - | - |
| STATUS_CHANNEL_ID | The ID of the channel where the bot will post status updates. |
| MEMBERS_UPDATE_ID | The ID of the channel where the bot will post member updates. |
| SUGGESTION_CHANNEL_ID | The ID of the channel where the bot will post suggestions from the `/suggestion` (`>suggestion`) command. |
| GUILD_UPDATE_ID | The ID of the channel where the bot will post guild updates. |
| GUILD_BLACKLIST | A comma-separated list of guild IDs that the bot should leave immediately upon joining. |
| GLOBAL_BLACKLIST | A comma-separated list of user IDs that are globally blacklisted from using the bot. |
| SUPERUSER_WHITELIST | A comma-separated list of user IDs that have superuser permissions. |

> If Reddit client secret, ID, and token are not configured, it will use the normal API instead of going through OAUTH if not specified.

## AI model (local or external)

By default, `aiModelProvider` in `utils/config/config.jsonc` is set to `local`, which runs a GGUF model on your machine. The model file `defaultLocalAIModel` is loaded from `utils/helpers/aiModels/`. If it's missing, it is downloaded automatically on startup from `localAIModelURL` (a Hugging Face `hf:` URI or a direct link). To use a different model, change both keys, or drop your own `.gguf` file in that folder and set `defaultLocalAIModel` to its file name.

If you don't want to provide a model file, set `aiModelProvider` to `"external"` in `utils/config/config.jsonc` and set `GEMINI_API_KEY` in your `.env` file. Commands that always require accurate answers (like `playai` and `asktts`) use Gemini regardless of this setting, so they need `GEMINI_API_KEY` too.

## Add your own music library

If you wish to add your own library, make a music folder in the root of the project and add your files there, they will be used for query and spotify search and will be given as the first choice in the 10 choices list.

You can also configure the file extensions in the config file.

# Running the bot

```sh
npm start
```

This runs `index.js`, a sharding manager that runs the validators and database migrations once, then spawns one `bot.js` process per shard and restarts any shard that dies. The local AI model is also loaded once in the manager and shared by all shards.

| Script | What it does |
| - | - |
| `npm start` | Starts the bot through the sharding manager (use this in production). |
| `npm run start:dev` | Same, with deprecation and warning stack traces enabled. |
| `npm run start:standalone` | Starts a single `bot.js` process without sharding. |
| `npm run lint` | Runs ESLint on the project. |

Set `SERVER=dev` (and optionally `DEV_TOKEN`) to run a development instance that only responds to `OWNER_ID`.

# Database

The bot supports two database backends: a local SQLite file (easiest) or a MySQL server.

## Local SQLite (recommended for self-hosting)

No server or manual setup is required, the database file and its tables are created automatically on startup.

1. Make sure dependencies are installed (`npm install`), `better-sqlite3` is included.
2. Add this line to your `.env` file:

    ```env
    DATABASE_URL=sqlite:./bot.db
    ```

    The part after `sqlite:` is the path of the database file (relative to the project root). The file will be created if it doesn't exist.
3. Start the bot. The migrations in `migrations/sqlite` are applied automatically.

To back up your data, copy the `.db` file while the bot is stopped.

## MySQL

Create an empty database and a user with access to it, then set the connection URL in your `.env` file:

```env
DATABASE_URL=mysql://user:password@host:port/database
```

Migrations are applied automatically on startup.

## No Database Mode

As of version 5.8.0, you can run the bot without a database. Simply don't provide the `DATABASE_URL` in your `.env` file. Note that some features requiring persistence will be disabled in this mode.

# Help and support

If you need help, feel free to join the [support server](https://discord.gg/pqKE2QZrFM) and ask for help.

# Known issues

If you are hosting on a VPS and use Youtube for the music part, your IP might get blocked by YouTube as it systematically blocks IPs that are from a VPS, in this case, you can disable YouTube and use Deezer or SoundCloud instead by modifying the config in `utils/config/config.jsonc`.

[JavaScript-Badge]: https://img.shields.io/badge/JavaScript-%23323330.svg?style=flat&logo=javascript&logoColor=%23F7DF1E
[JavaScript-Url]: https://en.wikipedia.org/wiki/JavaScript "JavaScript"