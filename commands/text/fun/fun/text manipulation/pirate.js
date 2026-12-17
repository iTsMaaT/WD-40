import embedGenerator from "#utils/helpers/embedGenerator.js";

// Multi-word phrases are listed first so they are matched before single words
const phrases = {
    "excuse me": "arrr",
    "you are": "ye be",
    "are you": "be ye",
    "i am": "i be",
    "is not": "be not",
    "are not": "be not",
    "isn't": "be not",
    "aren't": "be not",
    "don't know": "dunno",
    "my friend": "me hearty",
    "of course": "aye, o' course",
    "how are you": "how be ye farin'",
};

const words = {
    "hello": "ahoy",
    "hi": "ahoy",
    "hey": "avast",
    "goodbye": "fair winds",
    "bye": "fair winds",
    "yes": "aye",
    "yeah": "aye",
    "no": "nay",
    "nope": "nay",
    "my": "me",
    "you": "ye",
    "your": "yer",
    "you're": "ye be",
    "yours": "yers",
    "is": "be",
    "are": "be",
    "am": "be",
    "the": "th'",
    "of": "o'",
    "to": "t'",
    "and": "an'",
    "for": "fer",
    "over": "o'er",
    "ever": "e'er",
    "never": "ne'er",
    "them": "'em",
    "there": "thar",
    "where": "whar",
    "friend": "matey",
    "friends": "mateys",
    "buddy": "bucko",
    "man": "scallywag",
    "men": "scallywags",
    "guy": "landlubber",
    "guys": "landlubbers",
    "person": "swab",
    "people": "swabs",
    "dude": "matey",
    "boss": "cap'n",
    "captain": "cap'n",
    "sir": "matey",
    "woman": "lass",
    "girl": "lass",
    "boy": "lad",
    "money": "doubloons",
    "cash": "booty",
    "treasure": "booty",
    "drink": "grog",
    "beer": "grog",
    "alcohol": "rum",
    "boat": "ship",
    "car": "ship",
    "house": "ship",
    "home": "port",
    "food": "grub",
    "stop": "avast",
    "look": "behold",
    "wow": "blow me down",
    "omg": "shiver me timbers",
    "lol": "yo ho ho",
    "lmao": "yo ho ho",
    "haha": "yo ho ho",
    "think": "reckon",
    "stupid": "addled",
    "dumb": "addled",
    "kill": "keelhaul",
    "steal": "plunder",
    "stole": "plundered",
    "good": "fine",
    "great": "grand",
    "awesome": "grand",
    "cool": "shipshape",
    "nice": "shipshape",
    "bad": "scurvy",
    "terrible": "cursed",
    "quickly": "smartly",
    "fast": "smartly",
    "tell": "be tellin'",
    "before": "afore",
    "between": "betwixt",
    "nothing": "naught",
    "something": "summat",
};

const exclamations = [
    "Arrr!",
    "Yo ho ho!",
    "Shiver me timbers!",
    "Avast!",
    "Blow me down!",
    "Yarrr!",
    "Savvy?",
    "Walk the plank!",
];

/**
 * Applies the capitalization pattern of the original text to the replacement
 * @param {string} original The matched text
 * @param {string} replacement The pirate replacement
 * @returns {string}
 */
function matchCase(original, replacement) {
    if (original.length > 1 && original === original.toUpperCase()) return replacement.toUpperCase();
    if (original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) {
        // Capitalize the first letter, skipping a leading apostrophe ("'em" -> "'Em")
        return replacement.replace(/[a-z]/i, (c) => c.toUpperCase());
    }
    return replacement;
}

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Converts text to pirate speak
 * @param {string} text The text to convert
 * @returns {string}
 */
export function piratify(text) {
    // Phrases first (longest first), then single words
    const entries = [...Object.entries(phrases), ...Object.entries(words)]
        .sort((a, b) => b[0].length - a[0].length);
    const lookup = new Map(entries.map(([k, v]) => [k, v]));
    const pattern = new RegExp(
        `(?<![\\w'])(${entries.map(([k]) => escapeRegex(k).replace(/ /g, "\\s+")).join("|")})(?![\\w'])`,
        "gi",
    );

    let result = text.replace(pattern, (match) => {
        const key = match.toLowerCase().replace(/\s+/g, " ");
        return matchCase(match, lookup.get(key) ?? match);
    });

    // Drop the trailing "g" on -ing words ("sailing" -> "sailin'"), keeping short words like "king" intact
    result = result.replace(/\b(\w{2,}in)g\b/gi, "$1'");

    // Sprinkle exclamations after some sentence endings
    result = result.replace(/([.!?])(\s+|$)/g, (match, punct, space) => {
        if (Math.random() < 0.35) {
            const exclamation = exclamations[Math.floor(Math.random() * exclamations.length)];
            return `${punct} ${exclamation}${space}`;
        }
        return match;
    });

    // Always end with a bit of pirate flair if there was no sentence ending
    if (!/[.!?]$/.test(result.trim())) result = `${result.trim()}, arrr!`;

    return result;
}

export default {
    name: "pirate",
    description: "Converts a text to pirate speak, arrr!",
    category: "text manipulation",
    usage: {
        required: {
            "string": "The text that will be manipulated",
        },
    },
    examples: ["Hello my friend, are you looking for the treasure?"],
    aliases: ["arr", "piratespeak"],

    /**
     * @param {import("#utils/log.js")} logger The logger instance for logging errors and warnings
     * @param {import("discord.js").Client} client The Discord client instance
     * @param {import("discord.js").Message} message The message object that triggered the command
     * @param {string[]} args The command arguments
     * @param {Object} flags The command flags
     * @returns {Promise<void>}
     */
    async execute(logger, client, message, args, flags) {
        if (!args[0]) return await message.reply({ embeds: [embedGenerator.warning("You need to provide a prompt.")] });

        const result = piratify(args.join(" "));
        if (result.length > 1000) return await message.reply({ embeds: [embedGenerator.error("The result is too long (>1000)")] });

        const embed = {
            color: 0xffffff,
            title: "Pirate speak",
            description: result,
            timestamp: new Date(),
        };
        message.reply({ embeds: [embed] });
    },
};
