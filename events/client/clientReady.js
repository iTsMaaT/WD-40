import { Events, ActivityType, version as discordjsVersion } from "discord.js";
import config from "#utils/config/configUtils.js";
import GuildManager from "#guildManager";
import randomMinMax from "#root/utils/functions/randomMinMax.js";
import { initConfFile } from "#root/utils/reddit/fetchRedditToken.js";
import { useMainPlayer } from "discord-player";
import { activateRotator } from "#utils/helpers/activityStatusRotator.js";
const player = useMainPlayer();
import { toEngineerNotation } from "#utils/functions/formattingFunctions.js";
import { updateCommands } from "#utils/helpers/deployCommands.js";
import LiveUpdatingBotStats from "#utils/helpers/liveUpdatingBotStats.js";
import { isPrimaryShard, shardLabel, totalShardCount, resolveChannel, sendToChannel } from "#utils/sharding/shardUtils.js";

export default {
    name: Events.ClientReady,
    once: false,
    log: true,
    /**
     * Initializes bot services and commands after the Discord client becomes ready.
     * @param {import("discord.js").Client} client The connected Discord client.
     * @param {object} logger The application logger.
     */
    async execute(client, logger) {
        const primary = isPrimaryShard(client);

        if (primary) {
            // v8 has no scanDeps(): audio runs in the embedded Remedia engine (bundled FFmpeg + libopus)
            console.log(`discord-player ${player.version} (Remedia embedded audio engine)`);
            console.log("Extractors ordered by priority:");

            // Sort extractors by priority in descending order
            const sortedExtractors = [...player.extractors.store.values()].sort((a, b) => b.priority - a.priority);

            // Calculate lengths for alignment
            const maxNameLength = Math.max(...sortedExtractors.map(e => e.identifier.length));
            const maxPriorityLength = Math.max(...sortedExtractors.map(e => e.priority.toString().length));

            // Log the extractors with aligned formatting
            for (const extractor of sortedExtractors) {
                // Extractors are registered as wrapper subclasses (see registerExtractors.js), so use the identifier
                const name = extractor.identifier;

                console.logger(`- ${name.padEnd(maxNameLength)} (${extractor.priority.toString().padStart(maxPriorityLength)})`);
            }
        }

        if (primary && process.env.SERVER != "dev" && process.env.STATUS_CHANNEL_ID) await sendToChannel(client, process.env.STATUS_CHANNEL_ID, "Bot starting!");

        logger.info(`[${shardLabel(client)}] Bot starting on [${process.env.SERVER}]...`);
        
        console.log("Activating activity status rotator...");
        await activateRotator(client, process.env.SERVER);
        console.log("Activity status rotator activated.");

        // Writes a shared file: only one shard should do it
        if (primary) {
            console.log("Initializing Reddit conf file...");
            await initConfFile();
            console.log("Reddit config file initialized.");
        }

        console.log("Guild manager initiation...");
        const guilds = client.guilds.cache;
        console.log(`Found ${guilds.size} guilds.`);
        await GuildManager.init(guilds, client);
        console.log("Guild manager initiation done.");

        console.log("Setting up commands...");
        // Application commands are global: deploy them once, not once per shard
        if (primary) await updateCommands(client, logger);
        client.discoveredCommands = undefined;
        console.log(`${client.slashcommands.size} (/) commands`);
        console.log(`${client.contextcommands.size} (ctx) commands`);
        console.log(`${client.commands.size} (text) commands (including aliases)`);
        console.log("commands setup done.");

        console.log("Discord.js version: " + discordjsVersion);
        const shardCount = totalShardCount(client);
        console.log(`${shardLabel(client)} ready (${shardCount} shard${shardCount > 1 ? "s" : ""} in total)`);
        config.set("SUPERUSER_WHITELIST", [...config.get("SUPERUSER_WHITELIST"), process.env.OWNER_ID]);
        console.log(`Whitelisted users: ${config.get("SUPERUSER_WHITELIST").join(", ")}`);
        if (process.env.SERVER == "dev") config.set("defaultSuperuserState", true);
        console.log(`Debug is ${config.get("defaultDebugState") ? "en" : "dis"}abled`);
        console.log(`Superuser is ${config.get("defaultSuperuserState") ? "en" : "dis"}abled`);

        if (primary && config.get("LIVE_UPDATE_CHANNEL_ID")) {
            console.log("Starting LiveUpdatingBotStats...");
            const liveUpdatingBotStats = new LiveUpdatingBotStats(client, await resolveChannel(client, config.get("LIVE_UPDATE_CHANNEL_ID")));
            liveUpdatingBotStats.start();
            console.log("LiveUpdatingBotStats started.");
        }

        console.log("Waiting for websocket to report sensical ping (> -1ms)");
        if (primary) {
            console.logger(`
                                                                                  
                                 ██████████████                                 
                           ██████████████████████████                           
                       ██████████████████████████████████                       
                    ████████████████████████████████████████                    
                 ██████████████                  ██████████████                 
               ███████████                            ███████████               
             ██████████                                  ██████████             
           █████████                                        █████████           
          █████████             █               █             ████████          
         ████████              █                 █             █████████        
       ████████              ██                   ██             ████████       
      ████████               █                     █              ████████      
      ███████               ██                     ██              ████████     
     ███████                ██                     ██               ███████     
    ███████                 ██                    ███                ███████    
    ██████                  ███    ██████████     ███                 ███████   
   ███████                  █████████████████████████                 ███████   
   ██████                 ██████████         ██████████                ██████   
   ██████             ████████████████     ████████████████            ███████  
  ███████           ████      █████████████████████     █████          ███████  
  ███████          ██         ███  ███     ███  ███         ██         ███████  
  ███████         █           ███   █       █   ███          ██        ███████  
  ███████        █            ████   ███████   ████            █       ███████  
   ██████        █             ████   █████   ████             █       ███████  
   ██████                       █████ █████ █████                      ██████   
   ███████                        █████████████                       ███████   
    ██████                           ███████                          ███████   
    ███████                          ███████                         ███████    
    ████████                        █████████                       ███████     
      ███████        ██           ████     █████           ██      ████████     
      ████████         █████████████         ██████████████       ████████      
       ████████                                                  ████████       
         ████████                                               ████████        
          █████████                                           ████████          
           █████████                                        █████████           
             ██████████                                  ██████████             
               ███████████                            ███████████               
                 ██████████████                  ██████████████                 
                    ████████████████████████████████████████                    
                       ██████████████████████████████████                       
                           ██████████████████████████                           
                                 ██████████████                                 
        
    `);
        }
        client.clientInitialized = true;
        // console.warn = console.warning;
        // start confirmation
        const interval = setInterval(() => {
            if (client.ws.ping !== -1) {
                if (primary && process.env.SERVER != "dev" && config.get("STATUS_CHANNEL_ID")) sendToChannel(client, config.get("STATUS_CHANNEL_ID"), `Bot Online!, **Ping**: \`${client.ws.ping}ms\``);
                logger.info(`[${shardLabel(client)}] Bot started successfully with a websocket ping of ${client.ws.ping}ms`);
                clearInterval(interval);
            }
        }, 500);
    },
};