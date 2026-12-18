// Draft Day v2: the deal never comes up short, and Rounds 4–5 (draft, blind scouts, combos, reference sheet).
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const { runAction, clearRuns } = load("lib/v2/actions.ts");
const D = load("lib/v2/deck.ts");
const E = load("lib/v2/engine.ts");
const { litQueries } = load("lib/v2/draft.ts");
const { sheetMarkdown } = load("lib/v2/sheet.ts");
const OA = load("lib/openalex.ts");

async function night() {
  clearRuns();
  const s = {};
  s.act = async (action, payload) => {
    const r = await runAction({ action, runId: s.run?.id, payload });
    if (r.body.run) s.run = r.body.run;
    return r;
  };
  await s.act("create");
  await s.act("loadSamplePlayer");
  await s.act("confirmPlayer");
  await s.act("skipBranches");
  await s.act("dealDeck");
  return s;
}
const lastBatch = (run) => run.ideas.filter((i) => i.source === "ai-draftday" && i.dealt === run.batches);
async function toDraft() {
  const s = await night();
  await s.act("makeIdeas");
  await s.act("loadEssayIdeas");
  await s.act("confirmPitch");
  return s;
}
const onPitch = (run) => run.ideas.filter((i) => i.source !== "ai-plain" && run.measure.points[i.id]);

const LIT_HOSTS = /api\.openalex\.org|api\.semanticscholar\.org|api\.crossref\.org|export\.arxiv\.org|ebi\.ac\.uk|api\.osf\.io/;
/** Answer OpenAlex requests with fixed works; the other literature APIs are "down"; nothing reaches the network. */
function fakeOpenAlex(works) {
  const real = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url, init) => {
    if (!LIT_HOSTS.test(String(url))) return real(url, init);
    if (!String(url).includes("api.openalex.org")) return new Response("down", { status: 503 });
    urls.push(String(url));
    return new Response(JSON.stringify({ results: works }), { status: 200, headers: { "content-type": "application/json" } });
  };
  delete process.env.OPENALEX_OFFLINE;
  return {
    urls,
    restore() {
      globalThis.fetch = real;
      process.env.OPENALEX_OFFLINE = "1";
    },
  };
}
const W = (n, title) => ({ id: `https://openalex.org/W${n}`, display_name: title, publication_year: 2020 + n, doi: null, authorships: [{ author: { display_name: `Author ${n}` } }], primary_location: { source: { display_name: "Journal of Sports Analytics" } } });

test("a deal is never one card: three locked cards still deal six (live combinations and mock)", async () => {
  const s = await night();
  for (const t of ["question", "setting", "method"]) await s.act("toggleLock", { type: t });
  assert.equal(D.combos(s.run.deck, s.run.hand, s.run.locked, 0, 6, 0).length, 6, "live combinations");
  await s.act("makeIdeas");
  const batch = lastBatch(s.run);
  assert.equal(batch.length, 6, "mock deal");
  const hand = s.run.hand;
  for (const i of batch) for (const t of ["question", "setting", "method"]) assert.ok(i.builtFrom.includes(hand[t]), "locked cards stay in every idea");
  assert.equal(new Set(batch.map((i) => i.builtFrom.join("|"))).size, 6, "six different combinations");
});

test("the sample deck never runs dry: six deals, three stranger and one sensible all deal six, never repeating", async () => {
  const s = await night();
  for (let k = 0; k < 3; k++) {
    assert.equal((await s.act("makeIdeas")).status, 200);
    assert.equal(lastBatch(s.run).length, 6, `normal deal ${k + 1}`);
  }
  await s.act("playWildcard", { on: true });
  for (const a of ["goStranger", "goStranger", "goStranger", "backToSensible"]) {
    assert.equal((await s.act(a)).status, 200, a);
    assert.equal(lastBatch(s.run).length, 6, a);
  }
  const ai = s.run.ideas.filter((i) => i.source === "ai-draftday");
  assert.equal(new Set(ai.map((i) => i.builtFrom.join("|"))).size, ai.length, "no combination dealt twice");
  for (const i of ai) {
    assert.match(i.question, /\?$/, `${i.code} is one question`);
    assert.ok(i.question.split(/\s+/).length >= 12, `${i.code} is a full question`);
    assert.ok(i.whyNew.length > 20, `${i.code} says why it's new`);
  }
});

test("Round 4 gates: draft only after the pitch, three picks at most, final pick from the team", async () => {
  const s = await night();
  await s.act("makeIdeas");
  const id = s.run.ideas.find((i) => i.source === "ai-draftday").id;
  assert.equal((await s.act("draftCard", { ideaId: id })).status, 409, "no draft before the pitch is confirmed");
  await s.act("confirmPitch");
  const cards = onPitch(s.run);
  for (const c of cards.slice(0, 3)) assert.equal((await s.act("draftCard", { ideaId: c.id })).status, 200);
  assert.equal((await s.act("draftCard", { ideaId: cards[3].id })).status, 409, "team is full");
  assert.equal((await s.act("setFinalPick", { ideaId: cards[3].id })).status, 409, "final pick must be in the team");
  assert.equal((await s.act("buildSheet")).status, 409, "no sheet without a final pick");
  let r = await s.act("setFinalPick", { ideaId: cards[0].id });
  assert.equal(r.body.maxRound, 4);
  r = await s.act("buildSheet");
  assert.equal(r.body.maxRound, 5);
  r = await s.act("releaseCard", { ideaId: cards[0].id });
  assert.equal(s.run.finalPick, undefined, "releasing the final pick clears it");
  assert.equal(r.body.maxRound, 4, "the sheet no longer matches a final pick");
});

test("scouts are blind: title, question and method only, never the code, source, why-new line or cards", async () => {
  const s = await toDraft();
  const mine = s.run.ideas.find((i) => i.source === "human" && s.run.measure.points[i.id]);
  const ai = s.run.ideas.find((i) => i.source === "ai-draftday");
  await s.act("draftCard", { ideaId: mine.id });
  await s.act("draftCard", { ideaId: ai.id });
  const calls = s.run.chatlog.filter((c) => /^4 Draft: .* try [12]/.test(c.step));
  assert.equal(calls.length, 2 * 3 * 2, "three scouts twice per pick (Reviewer 2 skipped: OpenAlex offline)");
  for (const c of calls) {
    const text = `${c.system}\n${c.prompt}`;
    assert.match(c.context, /^blind/);
    for (const idea of [mine, ai]) {
      assert.ok(!new RegExp(`\\b${idea.code}\\b`).test(text), `no code ${idea.code}`);
      if (idea.whyNew) assert.ok(!text.includes(idea.whyNew), "no why-new line");
    }
    for (const t of ai.builtFromTitles) assert.ok(!text.includes(`${t}:`) && !text.includes(`card: ${t}`), "no deck cards");
    assert.ok(!/\b(human|ai-draftday|ai-plain|my idea|Draft Day card|source)\b/i.test(c.prompt), "no source");
  }
  for (const id of s.run.drafted) {
    const sc = s.run.scouting[id];
    assert.equal(sc.takes.length, 4);
    for (const t of sc.takes) assert.equal(t.unstable, t.meter !== t.meter2, "unstable means the two meters differ");
  }
});

test("offline literature is 'not checked', never 'nothing close', on the scout card and the sheet", async () => {
  const s = await toDraft();
  const id = onPitch(s.run)[0].id;
  await s.act("draftCard", { ideaId: id });
  const sc = s.run.scouting[id];
  assert.equal(sc.lit.status, "offline");
  const r2 = sc.takes.find((t) => t.scout === "reviewer2");
  assert.equal(r2.meter, null);
  assert.match(r2.line, /Couldn't check/);
  await s.act("setFinalPick", { ideaId: id });
  await s.act("buildSheet");
  const md = sheetMarkdown(s.run);
  assert.match(md, /Not checked: most of the literature APIs did not answer/);
  assert.ok(!/returned nothing|found nothing close/.test(md), "offline is not shown as empty");
  assert.ok(!/since OpenAlex found nothing close/.test(md));
});

test("the reference sheet lists only works OpenAlex returned, with links, and searches with short queries", async () => {
  const oa = fakeOpenAlex([W(1, "Goalkeeper movement on handball penalty throws"), W(2, "Team timeouts in elite handball"), W(3, "Seven-metre throw success in handball"), W(4, "Crowd size and home advantage")]);
  try {
    const s = await toDraft();
    const idea = onPitch(s.run).find((i) => i.source === "ai-draftday");
    await s.act("draftCard", { ideaId: idea.id });
    const sc = s.run.scouting[idea.id];
    assert.equal(sc.lit.status, "ok");
    assert.equal(sc.lit.works.length, 3, "the closest three");
    assert.ok(oa.urls.length >= 1 && oa.urls.length <= 3, "at most three searches per idea");
    for (const u of oa.urls) {
      assert.match(u, /filter=title_and_abstract\.search/);
      const q = decodeURIComponent(u.match(/title_and_abstract\.search%3A([^&]+)/)[1]).replace(/\+/g, " ");
      assert.ok(q.split(" ").length <= 4, `short query: ${q}`);
    }
    assert.notEqual(sc.takes.find((t) => t.scout === "reviewer2").meter, null);
    await s.act("setFinalPick", { ideaId: idea.id });
    await s.act("buildSheet");
    const md = sheetMarkdown(s.run);
    const returned = new Set(sc.lit.works.map((w) => w.title));
    const cited = [...md.matchAll(/^- Author \d.*$/gm)].map((m) => m[0]);
    assert.equal(cited.length, 3);
    for (const line of cited) assert.ok([...returned].some((t) => line.includes(t)), "every listed work came from OpenAlex");
    assert.ok(md.includes("<https://openalex.org/W"), "links to the work");
    assert.equal(s.run.sheet.steps.length, 3);
    assert.equal(s.run.sheet.supervisorQuestions.length, 3);
  } finally {
    oa.restore();
  }
});

test("an OpenAlex key is sent but never shown", () => {
  process.env.OPENALEX_API_KEY = "secret-key-123";
  try {
    assert.ok(OA.openAlexUrl("handball", 3).includes("api_key=secret-key-123"));
  } finally {
    delete process.env.OPENALEX_API_KEY;
  }
  assert.ok(!OA.openAlexUrl("handball", 3).includes("api_key"));
});

test("literature queries are a few keywords with the sport, not the whole question", () => {
  const qs = litQueries({ title: "What a two-minute suspension really costs", question: "In Singapore's Division One handball, how many goals does a two-minute suspension cost a team in the minutes after it?" });
  assert.equal(qs[0], "handball two-minute suspension");
  for (const q of qs) assert.ok(q.split(" ").length <= 4);
});

test("combos: a merged card is a Draft Day card that records its parents; my idea stays untouched", async () => {
  const s = await toDraft();
  const mine = s.run.ideas.find((i) => i.source === "human" && s.run.measure.points[i.id]);
  const ai = s.run.ideas.find((i) => i.source === "ai-draftday");
  await s.act("draftCard", { ideaId: mine.id });
  await s.act("draftCard", { ideaId: ai.id });
  const before = JSON.stringify(s.run.ideas.find((i) => i.id === mine.id));
  const r = await s.act("mergeCards", { a: mine.id, b: ai.id });
  assert.equal(r.status, 200);
  const merged = s.run.ideas[s.run.ideas.length - 1];
  assert.equal(merged.source, "ai-draftday");
  assert.deepEqual(merged.mergedFrom, [mine.code, ai.code]);
  assert.equal(JSON.stringify(s.run.ideas.find((i) => i.id === mine.id)), before, "my idea is unchanged");
  assert.deepEqual(s.run.drafted, [merged.id], "the combo replaces both picks in the team");
  assert.ok(s.run.measure.points[merged.id], "the combo is placed on the pitch");
  assert.equal(s.run.scouting[merged.id].takes.length, 4, "and scouted");
  assert.match(merged.question, /\?$/);
});

test("spread meter appears with two picks and goes with one", async () => {
  const s = await toDraft();
  const cards = onPitch(s.run);
  await s.act("draftCard", { ideaId: cards[0].id });
  assert.equal(s.run.spread, undefined);
  await s.act("draftCard", { ideaId: cards[1].id });
  assert.ok(["narrow", "some", "wide"].includes(s.run.spread.level));
  await s.act("releaseCard", { ideaId: cards[1].id });
  assert.equal(s.run.spread, undefined);
});

test("'Echoes your idea' flags an AI card closer to my idea than any plain-prompt idea", () => {
  const ideas = [
    { id: "h", code: "H1", source: "human" },
    { id: "p", code: "A1", source: "ai-plain" },
    { id: "a", code: "D1", source: "ai-draftday" },
    { id: "b", code: "D2", source: "ai-draftday" },
  ];
  const v = [[1, 0, 0], [0, 1, 0], [0.99, 0.1, 0], [0, 0, 1]];
  assert.deepEqual(E.echoes(ideas, v, "embeddings"), { a: "H1" });
});

test("the finished example night reaches the reference sheet on sample data", async () => {
  clearRuns();
  const r = await runAction({ action: "sampleNight" });
  assert.equal(r.status, 200);
  const run = r.body.run;
  assert.equal(r.body.maxRound, 5);
  assert.equal(run.sample, true);
  assert.equal(run.sheet.lane, "mock");
  assert.ok(run.drafted.length >= 2);
  assert.ok(run.chatlog.every((c) => c.lane === "mock"), "always scripted");
  const md = sheetMarkdown(run);
  assert.match(md, /Sample data/);
  assert.match(md, /## First three steps/);
});

test("a browser copy saved before Rounds 4–5 still loads", async () => {
  clearRuns();
  const s = await night();
  const old = structuredClone(s.run);
  delete old.drafted;
  delete old.scouting;
  delete old.literature;
  clearRuns();
  const r = await runAction({ action: "makeIdeas", runId: old.id, snapshot: old });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.run.drafted, []);
  assert.deepEqual(r.body.run.scouting, {});
});

// ---- regressions from the Fable review (15 Dec)

test("no wildcard sneaks into a deal that should have none (two locked; Back to sensible with locks)", async () => {
  const s = await night();
  await s.act("toggleLock", { type: "question" });
  await s.act("toggleLock", { type: "setting" });
  await s.act("makeIdeas");
  assert.equal(lastBatch(s.run).length, 6);
  for (const i of lastBatch(s.run)) assert.equal(i.builtFrom.length, 3, `${i.code} has no wildcard`);
  for (const t of ["question", "setting", "method"]) if (!s.run.locked.includes(t)) await s.act("toggleLock", { type: t });
  await s.act("backToSensible");
  for (const i of lastBatch(s.run)) assert.equal(i.builtFrom.length, 3, `sensible ${i.code} has no wildcard`);
});

test("an empty first search followed by a failed one reads 'not checked', not 'nothing found'", async () => {
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async (url, init) => {
    if (!LIT_HOSTS.test(String(url))) return real(url, init);
    if (!String(url).includes("api.openalex.org")) return new Response("down", { status: 503 });
    n++;
    if (n === 1) return new Response(JSON.stringify({ results: [] }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response("over budget", { status: 429 });
  };
  delete process.env.OPENALEX_OFFLINE;
  try {
    const s = await toDraft();
    const id = onPitch(s.run).find((i) => i.source === "ai-draftday").id;
    await s.act("draftCard", { ideaId: id });
    assert.equal(s.run.scouting[id].lit.status, "offline");
    assert.equal(s.run.scouting[id].takes.find((t) => t.scout === "reviewer2").meter, null);
  } finally {
    globalThis.fetch = real;
    process.env.OPENALEX_OFFLINE = "1";
  }
});

test("a combo of two of my ideas is never credited to me on the sheet", async () => {
  const s = await toDraft();
  const mine = s.run.ideas.filter((i) => i.source === "human" && s.run.measure.points[i.id]);
  assert.ok(mine.length >= 2);
  await s.act("draftCard", { ideaId: mine[0].id });
  await s.act("draftCard", { ideaId: mine[1].id });
  await s.act("mergeCards", { a: mine[0].id, b: mine[1].id });
  const merged = s.run.ideas[s.run.ideas.length - 1];
  await s.act("setFinalPick", { ideaId: merged.id });
  await s.act("buildSheet");
  const md = sheetMarkdown(s.run);
  assert.ok(!/my own idea/.test(md), "not credited to me");
  assert.match(md, /combo of H\d \+ H\d/);
});

test("Round 4 actions need a locked-in player card", async () => {
  const s = await toDraft();
  await s.act("reopenPlayer");
  assert.equal((await s.act("draftCard", { ideaId: onPitch(s.run)[0].id })).status, 409);
});

test("all six literature APIs are parsed, labelled with their name, and merged without duplicates", async () => {
  const L = load("lib/literature.ts");
  const J = (x) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
  const fake = async (url) => {
    const u = String(url);
    if (u.includes("openalex")) return J({ results: [W(1, "Two-minute suspensions in handball")].map((w) => ({ ...w, doi: "https://doi.org/10.1/same" })) });
    if (u.includes("semanticscholar")) return J({ data: [{ paperId: "p1", title: "Two-minute suspensions in handball", year: 2021, externalIds: { DOI: "10.1/same" } }, { paperId: "p2", title: "Exclusions and scoring", year: 2019, authors: [{ name: "B" }] }] });
    if (u.includes("crossref")) return J({ message: { items: [{ DOI: "10.2/cr", title: ["Two-minute suspension power play in handball"], issued: { "date-parts": [[2018]] }, "container-title": ["J Sports"] }] } });
    if (u.includes("arxiv")) return new Response(`<feed><entry><id>http://arxiv.org/abs/1</id><title>Penalty &amp; exclusion models</title><published>2020-01-01</published><author><name>C D</name></author></entry></feed>`, { status: 200 });
    if (u.includes("ebi.ac.uk")) return J({ resultList: { result: [{ id: "9", source: "MED", title: "Suspension effects on team handball.", authorString: "E F, G H.", pubYear: "2022", journalTitle: "JSS" }] } });
    if (u.includes("osf.io")) { assert.match(u, /filter%5Btitle%5D=handball/); return J({ data: [{ id: "x1", attributes: { title: "Handball throwing load", date_published: "2021-05-01" }, links: { html: "https://osf.io/preprints/sportrxiv/x1" } }] }); }
    throw new Error("unexpected " + u);
  };
  delete process.env.OPENALEX_OFFLINE;
  try {
    const res = await L.searchAllSources("handball two-minute suspension", { sport: "handball", fetchImpl: fake });
    assert.deepEqual(res.map((r) => r.status), ["ok", "ok", "ok", "ok", "ok", "ok"]);
    const all = res.flatMap((r) => r.works);
    for (const w of all) assert.ok(L.LIT_SOURCES.includes(w.source) && w.url, `${w.title} is labelled and linked`);
    assert.equal(all.find((w) => w.source === "arXiv").title, "Penalty & exclusion models");
    const merged = L.dedupe(all);
    assert.equal(merged.length, all.length - 1, "same DOI from two APIs counts once");
    const down = await L.searchAllSources("x", { fetchImpl: async () => { throw new Error("ENOTFOUND"); } });
    assert.ok(down.every((r) => r.status === "offline" && !r.works.length), "down means nothing, never a guess");
  } finally {
    process.env.OPENALEX_OFFLINE = "1";
  }
});

test("a Semantic Scholar key is sent as a header and never stored", async () => {
  const L = load("lib/literature.ts");
  process.env.SEMANTIC_SCHOLAR_API_KEY = "s2-secret";
  delete process.env.OPENALEX_OFFLINE;
  let seen = "";
  try {
    const res = await L.searchAllSources("handball", { sources: ["Semantic Scholar"], fetchImpl: async (url, init) => { seen = init.headers["x-api-key"]; assert.ok(!String(url).includes("s2-secret")); return new Response("busy", { status: 429 }); } });
    assert.equal(seen, "s2-secret");
    assert.equal(res[0].status, "offline");
    assert.ok(!JSON.stringify(res).includes("s2-secret"));
  } finally {
    delete process.env.SEMANTIC_SCHOLAR_API_KEY;
    process.env.OPENALEX_OFFLINE = "1";
  }
});

test("loose APIs keep only on-topic sports works", () => {
  const L = load("lib/literature.ts");
  const w = (title, venue) => ({ openalexId: title, title, authors: [], query: "", retrievedAt: "" });
  assert.equal(L.relevant(w("The two-minute horse: a history of trotters"), "handball two-minute suspension", "handball"), false);
  assert.equal(L.relevant(w("Why do the Boys Leave School?"), "netball boys leave", "netball"), false);
  assert.equal(L.relevant(w("Two-minute suspensions and goals in elite handball"), "handball two-minute suspension", "handball"), true);
});

// ---------------------------------------------------------------- 15 Dec (night): quick drafting, sessions, sheet v3

test("quick draft: a pick lands at once, unscouted, and scoutCard returns a patch without saving the run", async () => {
  const s = await toDraft();
  const [a] = onPitch(s.run);
  const r = await s.act("draftCard", { ideaId: a.id, scout: false });
  assert.equal(r.status, 200);
  assert.ok(s.run.drafted.includes(a.id));
  assert.equal(s.run.scouting[a.id], undefined, "no scouting yet");
  const rev = s.run.rev;
  const p = await runAction({ action: "scoutCard", runId: s.run.id, snapshot: s.run, payload: { ideaId: a.id } });
  assert.equal(p.status, 200);
  assert.equal(p.body.run, undefined, "a patch, not a run");
  assert.equal(p.body.patch.scouting.takes.length, 4);
  assert.ok(p.body.patch.chat.length >= 6, "scout calls go to the chatlog");
  assert.ok(p.body.patch.chat.every((c) => !/source|human|ai-draftday/i.test(c.prompt.split("Idea")[1] ?? "")), "still blind");
  // the stored run is untouched: same rev, still unscouted
  const again = await runAction({ action: "dismissNotices", runId: s.run.id });
  assert.equal(again.body.run.rev, rev + 1);
  assert.equal(again.body.run.scouting[a.id], undefined);
});

test("a scout patch built from an older copy never undoes a draft made meanwhile", async () => {
  const s = await toDraft();
  const [a, b] = onPitch(s.run);
  await s.act("draftCard", { ideaId: a.id, scout: false });
  const older = JSON.parse(JSON.stringify(s.run)); // what the browser sent for A's scouts
  await s.act("draftCard", { ideaId: b.id, scout: false }); // drafted while A's scouts work
  const p = await runAction({ action: "scoutCard", runId: older.id, snapshot: older, payload: { ideaId: a.id } });
  assert.equal(p.status, 200);
  const now = await runAction({ action: "dismissNotices", runId: s.run.id });
  assert.deepEqual(now.body.run.drafted, [a.id, b.id], "B is still in the team");
});

test("scouting a card that was released is refused (the browser drops the patch)", async () => {
  const s = await toDraft();
  const [a] = onPitch(s.run);
  await s.act("draftCard", { ideaId: a.id, scout: false });
  await s.act("releaseCard", { ideaId: a.id });
  const p = await runAction({ action: "scoutCard", runId: s.run.id, snapshot: s.run, payload: { ideaId: a.id } });
  assert.equal(p.status, 409);
});

test("final pick and the sheet wait for the scouts", async () => {
  const s = await toDraft();
  const [a] = onPitch(s.run);
  await s.act("draftCard", { ideaId: a.id, scout: false });
  assert.equal((await s.act("setFinalPick", { ideaId: a.id })).status, 409);
  assert.equal((await s.act("buildSheet")).status, 409);
});

test("sessions: a newer browser copy beats a stale server copy; a newer server copy beats an older browser copy", async () => {
  const s = await toDraft();
  const [a] = onPitch(s.run);
  const stale = JSON.parse(JSON.stringify(s.run));
  // the browser moves on (e.g. on another server instance): its copy has a higher rev and a drafted card
  const ahead = JSON.parse(JSON.stringify(s.run));
  ahead.drafted = [a.id];
  ahead.rev = stale.rev + 5;
  const r = await runAction({ action: "dismissNotices", runId: ahead.id, snapshot: ahead });
  assert.deepEqual(r.body.run.drafted, [a.id], "the browser copy wins");
  // now the server copy is newer than an old snapshot from another tab
  const r2 = await runAction({ action: "dismissNotices", runId: stale.id, snapshot: stale });
  assert.deepEqual(r2.body.run.drafted, [a.id], "the stored copy wins over an older snapshot");
  assert.ok(r2.body.run.rev > ahead.rev);
});

test("a snapshot for a different night is ignored", async () => {
  const s = await toDraft();
  const other = JSON.parse(JSON.stringify(s.run));
  other.id = "someone-else";
  other.rev = 999;
  other.drafted = ["x"];
  const r = await runAction({ action: "dismissNotices", runId: s.run.id, snapshot: other });
  assert.equal(r.body.run.id, s.run.id);
  assert.deepEqual(r.body.run.drafted, []);
});

test("sheet v3: who is asking (my words, verbatim), expected and null result, milestones, ethics, search phrases", async () => {
  const r = await runAction({ action: "sampleNight" });
  const run = r.body.run;
  const sh = run.sheet;
  assert.ok(sh.expected && sh.nullResult);
  assert.ok(sh.milestones.length >= 3 && sh.milestones.every((m) => /^Week \d+:/.test(m)));
  assert.ok(sh.milestones.some((m) => m.startsWith(`Week ${run.player.weeks}:`)));
  assert.ok(sh.ethics.length >= 1);
  assert.ok(sh.searchTerms.length >= 2);
  const md = sheetMarkdown(run);
  assert.match(md, /## Who is asking/);
  if (run.player.bug) assert.ok(md.includes(run.player.bug), "the player card is copied, not rewritten");
  assert.match(md, /not sources/);
  assert.match(md, /## Milestones to week/);
  assert.match(md, /## Ethics and permissions/);
});

test("an old sheet (before v3) still renders", async () => {
  const r = await runAction({ action: "sampleNight" });
  const run = r.body.run;
  for (const k of ["expected", "nullResult", "milestones", "ethics", "searchTerms"]) delete run.sheet[k];
  const md = sheetMarkdown(run);
  assert.match(md, /## Closest existing work/);
  assert.doesNotMatch(md, /Milestones|Searches to run next/);
});

test("the sheet prompt in use is v3 and asks for phrases, never sources", () => {
  const { loadPrompt } = load("lib/prompts.ts");
  const p = loadPrompt("sheet", { weeks: 8 });
  assert.equal(p.version, "sheet.v3.md");
  assert.match(p.user, /never titles, authors or sources/);
  assert.match(p.user, /week 8/);
});

test("literature queries drop filler words and lead with sport terms", () => {
  const qs = litQueries({ title: "Misses that were really goalkeeper wins", question: "In handball, how many shots logged as misses were forced by the goalkeeper's movement?" });
  assert.equal(qs[0], "handball misses goalkeeper");
  assert.ok(qs.includes("handball goalkeeper"));
  for (const q of qs) assert.doesNotMatch(q, /\b(were|really|wins)\b/);
});

test("the Semantic Scholar key is redacted from errors and the chatlog", () => {
  const { redact } = load("lib/llm.ts");
  process.env.SEMANTIC_SCHOLAR_API_KEY = "s2-secret-key-1234567";
  try {
    assert.equal(redact("failed with s2-secret-key-1234567 in it"), "failed with [redacted] in it");
  } finally {
    delete process.env.SEMANTIC_SCHOLAR_API_KEY;
  }
});

test("the first deal runs the plain-prompt baseline alongside the idea call and still logs both", async () => {
  const s = await night();
  await s.act("makeIdeas");
  const steps = s.run.chatlog.map((c) => c.step);
  assert.ok(steps.filter((x) => x.startsWith("3 Everyone's pick")).length >= 2);
  assert.ok(steps.some((x) => x.startsWith("2 Deck: make idea cards")));
  assert.ok(s.run.measure, "placed on the pitch");
});

test("suggested search phrases never carry a source", () => {
  const { isSearchPhrase } = load("lib/v2/draft.ts");
  assert.equal(isSearchPhrase("handball goalkeeper anticipation"), true);
  assert.equal(isSearchPhrase("handball doing penalties"), true);
  for (const bad of ["Chiappori and Levitt penalty kicks", "Palacios-Huerta 2003 minimax", "doi 10.1000/xyz", "Smith et al goalkeepers", "https://example.org"]) assert.equal(isSearchPhrase(bad), false, bad);
});

test("a four-week sheet has milestones in order and none past the deadline", async () => {
  const s = await toDraft();
  s.run.player.weeks = 4;
  const D2 = load("lib/v2/draft.ts");
  const idea = onPitch(s.run)[0];
  const sh = D2.mockSheet(s.run, idea);
  const weeks = sh.milestones.map((m) => Number(m.match(/^Week (\d+):/)[1]));
  assert.deepEqual([...weeks].sort((a, b) => a - b), weeks, "in order");
  assert.equal(new Set(weeks).size, weeks.length, "no repeats");
  assert.ok(Math.max(...weeks) <= 4);
});

test("a sheet reply missing the v3 fields still parses", () => {
  const { SheetOutSchema } = load("lib/v2/types.ts");
  const o = SheetOutSchema.parse({ closestNote: "x", dataExists: [], dataCollect: [], method: "m", identification: "i", steps: [], risk: "r", riskTest: "t", supervisorQuestions: [] });
  assert.deepEqual(o.searchTerms, []);
  assert.equal(o.expected, "");
});
