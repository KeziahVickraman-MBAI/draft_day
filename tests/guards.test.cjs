// Non-negotiables: blind judging, no invented citations, keys never leak, mock fallback.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const E = load("lib/engine.ts");
const { flagUnverified, hasUnverified } = load("lib/citations.ts");
const OA = load("lib/openalex.ts");
const L = load("lib/llm.ts");
const { embedTexts } = load("lib/embed.ts");
const { z } = require("zod");

test("scouts are blind: the prompt carries no source, lane or code", () => {
  const idea = { id: "x", code: "H1", source: "human", lane: "me", title: "Handball goalkeeper decision support", question: "q", createdAt: "" };
  const p = { ideaId: "x", question: "Q?", data: "D", identification: "I", contribution: "C", threat: "T", updatedAt: "" };
  const design = E.blindDesign(idea, p);
  assert.deepEqual(Object.keys(design).sort(), ["contribution", "data", "identification", "question", "threat", "title"]);
  for (const s of ["methodologist", "data", "coach", "reviewer2"]) {
    const pr = E.scoutPrompt(s, design, "");
    const text = (pr.system + pr.user).toLowerCase();
    for (const leak of ["human", "ai-plain", "ai-draftday", "draft day", "source:", "lane", "h1"]) {
      assert.ok(!text.includes(leak), `${s} prompt leaks "${leak}"`);
    }
  }
});

test("Reviewer 2 must subtract something below 1σ", () => {
  const { enforcePenalty } = load("config/scouts.ts");
  assert.equal(enforcePenalty(0, 0.4), 1);
  assert.equal(enforcePenalty(0, 2.5), 0);
  assert.equal(enforcePenalty(14, 3), 10);
  assert.equal(enforcePenalty(0, undefined), 1);
});

test("author-year and DOI patterns in model text are flagged unverified", () => {
  assert.ok(hasUnverified("As shown by Chiappori et al. (2002), penalties are mixed."));
  assert.ok(hasUnverified("See Palacios-Huerta (2003)."));
  assert.ok(hasUnverified("doi:10.1257/000282802760015757"));
  assert.ok(hasUnverified("(Gentner, 1983)"));
  assert.ok(!hasUnverified("Did hosting the Nations Cup 2026 lift registrations?"));
  assert.ok(!hasUnverified("The Impact Player rule, 2023, changed deployment."));
  const segs = flagUnverified("Check Smith and Jones 2019 first.");
  assert.ok(segs.some((s) => s.unverified && s.text.includes("Smith and Jones 2019")));
});

test("OpenAlex results are parsed; offline returns nothing", async () => {
  const fake = async (url) => {
    assert.match(String(url), /api\.openalex\.org\/works\?search=handball/);
    return new Response(
      JSON.stringify({
        results: [
          { id: "https://openalex.org/W1", display_name: "A paper", publication_year: 2020, doi: "https://doi.org/10.1/x", cited_by_count: 3, authorships: [{ author: { display_name: "A. Author" } }], primary_location: { source: { display_name: "J" } } },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  delete process.env.OPENALEX_OFFLINE;
  const ok = await OA.searchWorks("handball 7-metre", 5, fake);
  assert.equal(ok.status, "ok");
  assert.equal(ok.works[0].openalexId, "https://openalex.org/W1");
  assert.equal(ok.works[0].authors[0], "A. Author");
  const down = await OA.searchWorks("handball", 5, async () => { throw new Error("ENOTFOUND"); });
  assert.equal(down.status, "offline");
  assert.equal(down.works.length, 0);
  process.env.OPENALEX_OFFLINE = "1";
});

test("OpenAlex mailto is only sent when configured", () => {
  delete process.env.OPENALEX_MAILTO;
  assert.ok(!OA.openAlexUrl("x", 5).includes("mailto"));
  process.env.OPENALEX_MAILTO = "someone@example.org";
  assert.ok(OA.openAlexUrl("x", 5).includes("mailto=someone%40example.org"));
  delete process.env.OPENALEX_MAILTO;
});

test("a failing live lane falls back to sample data and never leaks the key", async () => {
  process.env.HF_TOKEN = "hf_SECRETSECRETSECRET123";
  const realFetch = global.fetch;
  global.fetch = async () => { throw new Error("401 bad token hf_SECRETSECRETSECRET123"); };
  try {
    const res = await L.ask({
      step: "t",
      lane: { id: "hf:test", kind: "hf", model: "test" },
      prompt: { version: "x.v1.md", system: "", user: "hi" },
      schema: z.object({ a: z.number() }),
      purpose: "ideas",
      mock: () => ({ a: 1 }),
    });
    assert.equal(res.fellBack, true);
    assert.deepEqual(res.data, { a: 1 });
    assert.ok(res.entry.mock);
    assert.ok(!JSON.stringify(res.entry).includes("SECRET"), "key leaked into chatlog");
  } finally {
    global.fetch = realFetch;
    delete process.env.HF_TOKEN;
  }
});

test("extractJson handles fences and chatter", () => {
  assert.deepEqual(L.extractJson('Sure!\n```json\n{"a": 1}\n```'), { a: 1 });
  assert.deepEqual(L.extractJson('Here: {"b": [1,2]} done'), { b: [1, 2] });
  assert.throws(() => L.extractJson("no json"));
});

test("embeddings: only Draft Day's own service is trusted", async () => {
  delete process.env.EMBED_DISABLE;
  try {
    const own = await embedTexts(["a b", "c d"], async () => Response.json({ service: "draft-day-embed", model: "m", vectors: [[1, 0], [0, 1]] }));
    assert.equal(own.method, "embeddings");
    const foreign = await embedTexts(["handball goal", "netball court"], async () => Response.json({ model: "other", vectors: [[1, 0], [0, 1]] }));
    assert.equal(foreign.method, "tfidf");
    assert.match(foreign.note, /Another program/);
    const down = await embedTexts(["a", "b"], async () => { throw new Error("ECONNREFUSED"); });
    assert.equal(down.method, "tfidf");
  } finally {
    process.env.EMBED_DISABLE = "1";
  }
});

test("lanes: no keys means mock mode", () => {
  const env = load("lib/env.ts");
  const prev = process.env.MOCK_AI;
  process.env.MOCK_AI = "false";
  assert.equal(env.isMock(), true);
  assert.equal(env.lanes()[0].kind, "mock");
  process.env.ANTHROPIC_API_KEY = "sk-ant-test";
  assert.equal(env.isMock(), false);
  assert.equal(env.lanes()[0].id, "claude:claude-opus-5-5");
  delete process.env.ANTHROPIC_API_KEY;
  process.env.MOCK_AI = prev;
});
