const { config } = require("./config/aiConfig");
const ai = require("./services/aiService");
const openrouterService = require("./services/openrouterService");

(async () => {
    console.log("cwd:", process.cwd());
    console.log("OpenRouter API key loaded:", process.env.OPENROUTER_API_KEY ? "YES" : "NO");
    console.log("config.ai.openrouterKey set?:", config.ai.openrouterKey ? "YES" : "NO");
    console.log("config.ai.openrouterModel:", config.ai.openrouterModel);
    console.log("config.ai.openrouterUrl:", config.ai.openrouterUrl);
    console.log("resolvedProvider:", config.ai.resolvedProvider);

    console.log("\n--- TEST 1: What is Java? (via real aiService path) ---");
    try {
        const r1 = await ai.generateReply({ message: "What is Java?" });
        console.log("source:", r1.source);
        console.log("reply:\n" + r1.reply.slice(0, 800));
    } catch (e) {
        console.log("UNEXPECTED THROW:", e.message);
    }

    console.log("\n--- TEST 2: Who is the Prime Minister of India? (web search) ---");
    try {
        const r2 = await ai.generateReply({ message: "Who is the Prime Minister of India?" });
        console.log("source:", r2.source);
        console.log("reply:\n" + r2.reply.slice(0, 800));
    } catch (e) {
        console.log("UNEXPECTED THROW:", e.message);
    }

    console.log("\n--- TEST 3: direct openrouterService.chat raw ---");
    try {
        const r3 = await openrouterService.chat({ messages: [{ role: "user", content: "Say OK" }] });
        console.log("direct chat OK:", r3.slice(0, 100));
    } catch (e) {
        console.log("UNEXPECTED THROW:", e.message, "status:", e.status);
    }

    process.exit(0);
})();