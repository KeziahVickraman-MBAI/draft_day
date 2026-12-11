// Shared test setup: mock mode, no network, run from the project root.
const path = require("node:path");
process.env.MOCK_AI = "true";
process.env.OPENALEX_OFFLINE = "1";
process.env.EMBED_DISABLE = "1";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.HF_TOKEN;
const root = path.join(__dirname, "..", "..");
process.chdir(root);
const load = (p) => require(path.join(root, p));
module.exports = { root, load };
