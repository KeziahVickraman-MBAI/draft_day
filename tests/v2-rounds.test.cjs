// Draft Day v2, Rounds 1–3 in mock mode, through the same dispatcher the API uses.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const { runAction, clearRuns } = load("lib/v2/actions.ts");
const L = load("lib/v2/labels.ts");
const { LABELS } = load("lib/v2/types.ts");

async function night() {
  clearRuns();
  const s = {};
  s.act = async (action, payload) => {
    const r = await runAction({ action, runId: s.run?.id, payload });
    if (r.body.run) s.run = r.body.run;
    return r;
  };
  await s.act("create");
  return s;
}
const card = (run, id) => run.deck.find((c) => c.id === id);
const batch = (run, n) => run.ideas.filter((i) => i.source === "ai-draftday" && i.dealt === n);

test("Round 1–3 gates: nothing moves on without my click", async () => {
  const s = await night();
  assert.equal(s.run.version, 2);
  assert.equal((await s.act("confirmPlayer")).status, 409, "empty player card");
  assert.equal((await s.act("dealDeck")).status, 409, "no deck before the player card");
  await s.act("loadSamplePlayer");
  let r = await s.act("confirmPlayer");
  assert.equal(r.body.maxRound, 2);
  assert.equal((await s.act("updatePlayer", { player: { sport: "x" } })).status, 409, "locked once confirmed");
  assert.equal((await s.act("makeIdeas")).status, 409, "no ideas before the deck");
  await s.act("skipBranches");
  await s.act("dealDeck");
  for (const t of ["question", "setting", "method", "wildcard"]) assert.ok(s.run.deck.filter((c) => c.type === t).length >= 6, `${t} cards dealt`);
  assert.equal(s.run.hand.wildcard, null, "the wildcard is played by choice");
  r = await s.act("makeIdeas");
  assert.equal(r.body.maxRound, 3);
  assert.equal((await s.act("confirmPitch")).status, 200);
  assert.equal(s.run.ideas.filter((i) => i.source === "ai-draftday").length, 6);
});

test("Everyone's pick is a plain prompt with no context, and every call logs its context", async () => {
  const s = await night();
  await s.act("loadSamplePlayer");
  await s.act("confirmPlayer");
  await s.act("skipBranches");
  await s.act("dealDeck");
  await s.act("makeIdeas");
  const plain = s.run.ideas.filter((i) => i.source === "ai-plain");
  assert.equal(plain.length, 30);
  const base = s.run.chatlog.filter((c) => /Everyone's pick/.test(c.step));
  assert.equal(base.length, 3);
  for (const c of base) {
    assert.match(c.context, /^none/);
    assert.ok(!c.prompt.includes("Singapore") && !c.prompt.includes("handball"), "no player card in the plain prompt");
  }
  assert.ok(s.run.chatlog.every((c) => typeof c.context === "string" && c.context.length > 0));
  const idea = s.run.chatlog.find((c) => /make idea cards/.test(c.step));
  assert.ok(idea.prompt.includes("Singapore, Division One"), "idea calls do get the player card");
  assert.ok(idea.prompt.includes("Combination 1:"));
});

test("every idea card is a real research question with a why-new line, a label and a known origin", async () => {
  const s = await night();
  await s.act("loadSamplePlayer");
  await s.act("confirmPlayer");
  await s.act("skipBranches");
  await s.act("dealDeck");
  await s.act("makeIdeas");
  for (const i of s.run.ideas.filter((x) => x.source === "ai-draftday")) {
    assert.match(i.question, /\?$/, `${i.code} ends with a question mark`);
    assert.ok(i.question.split(/\s+/).length >= 12, `${i.code} is a full question`);
    assert.ok(i.whyNew.length > 20, `${i.code} has a why-new line`);
    assert.ok(LABELS.includes(s.run.measure.points[i.id].label), `${i.code} has a label`);
    assert.ok(i.builtFrom.length >= 3 && i.builtFrom.every((id) => card(s.run, id)), `${i.code} points at real deck cards`);
    assert.deepEqual(i.builtFrom.map((id) => card(s.run, id).title), i.builtFromTitles);
  }
  // the first idea is the hand exactly as dealt
  const d1 = s.run.ideas.find((i) => i.code === "D1");
  assert.deepEqual(d1.builtFrom, [s.run.hand.question, s.run.hand.setting, s.run.hand.method]);
  // the plain-prompt ideas mostly sit in the middle
  const plainLabels = s.run.ideas.filter((i) => i.source === "ai-plain").map((i) => s.run.measure.points[i.id].label);
  assert.ok(plainLabels.filter((l) => l === "Crowded").length >= 20);
  assert.ok(plainLabels.every((l) => l === "Crowded" || l === "Familiar"));
});

test("lock, swap and play a wildcard", async () => {
  const s = await night();
  await s.act("loadSamplePlayer");
  await s.act("confirmPlayer");
  await s.act("skipBranches");
  await s.act("dealDeck");
  const before = s.run.hand.method;
  await s.act("swapCard", { type: "method" });
  assert.notEqual(s.run.hand.method, before);
  assert.equal((await s.act("toggleLock", { type: "wildcard" })).status, 409, "no wildcard to lock yet");
  await s.act("playWildcard", { on: true });
  assert.ok(s.run.hand.wildcard);
  await s.act("toggleLock", { type: "setting" });
  assert.equal((await s.act("swapCard", { type: "setting" })).status, 409, "a locked card cannot be swapped");
  await s.act("makeIdeas");
  const dealt = batch(s.run, 1);
  assert.ok(dealt.length >= 1);
  for (const i of dealt) {
    assert.ok(i.builtFrom.includes(s.run.hand.setting), `${i.code} keeps the locked setting`);
    assert.equal(i.builtFrom.length, 4, `${i.code} uses the played wildcard`);
  }
});

test("Go stranger reaches further through the wildcard (three times at most); Back to sensible stays feasible", async () => {
  const s = await night();
  await s.act("loadSamplePlayer");
  await s.act("confirmPlayer");
  await s.act("skipBranches");
  await s.act("dealDeck");
  await s.act("makeIdeas");
  for (let level = 1; level <= 3; level++) {
    assert.equal((await s.act("goStranger")).status, 200);
    assert.equal(s.run.level, level);
    const dealt = batch(s.run, s.run.batches);
    assert.ok(dealt.length >= 1, `level ${level} dealt cards`);
    for (const i of dealt) {
      const wild = i.builtFrom.map((id) => card(s.run, id)).find((c) => c.type === "wildcard");
      assert.ok(wild && wild.reach >= level, `${i.code} uses a wildcard reaching ≥ ${level}`);
    }
    assert.match(s.run.log.at(-1).what, new RegExp(`Went stranger \\(level ${level}\\)`));
    assert.match(s.run.log.at(-1).effect, /^New cards: /);
    assert.equal(s.run.log.at(-1).why, "", "why is mine to write");
  }
  assert.equal((await s.act("goStranger")).status, 409, "three times at most");
  assert.equal((await s.act("backToSensible")).status, 200);
  for (const i of batch(s.run, s.run.batches)) {
    const cs = i.builtFrom.map((id) => card(s.run, id));
    assert.ok(!cs.some((c) => c.type === "wildcard"), `${i.code}: no wildcard`);
    assert.equal(cs.find((c) => c.type === "setting").reach, 0, `${i.code}: home setting`);
    assert.ok(cs.find((c) => c.type === "method").reach <= 1, `${i.code}: a method I know`);
  }
  assert.equal(s.run.level, 0);
  // no sample idea is dealt twice
  const keys = s.run.ideas.filter((i) => i.scriptKey).map((i) => i.scriptKey);
  assert.equal(new Set(keys).size, keys.length);
});

test("my essay ideas H1–H7 load unchanged and are placed once they have their own question", async () => {
  const s = await night();
  await s.act("loadSamplePlayer");
  await s.act("confirmPlayer");
  await s.act("skipBranches");
  await s.act("dealDeck");
  await s.act("makeIdeas");
  await s.act("loadEssayIdeas");
  await s.act("loadEssayIdeas");
  const mine = s.run.ideas.filter((i) => i.source === "human");
  assert.deepEqual(mine.map((i) => i.code), ["H1", "H2", "H3", "H4", "H5", "H6", "H7"], "loaded once");
  assert.ok(mine.every((i) => i.whyNew === "" && i.builtFrom.length === 0), "nothing generated for my ideas");
  const placed = mine.filter((i) => s.run.measure.points[i.id]).map((i) => i.code);
  assert.deepEqual(placed, ["H1", "H2"], "H3–H7 are title-only, so they wait for my question");
  const h3 = mine.find((i) => i.code === "H3");
  assert.equal((await s.act("setMyQuestion", { ideaId: h3.id, question: "Netball's rise in Singapore" })).status, 409);
  assert.equal((await s.act("setMyQuestion", { ideaId: s.run.ideas.find((i) => i.code === "D1").id, question: "TEST ONLY: a question long enough?" })).status, 409, "AI cards are never edited as mine");
  await s.act("setMyQuestion", { ideaId: h3.id, question: "TEST ONLY: did hosting the Nations Cup raise netball club sign-ups in Singapore?" });
  assert.ok(s.run.measure.points[h3.id], "H3 is placed once it has a question");
  assert.equal(s.run.ideas.find((i) => i.id === h3.id).source, "human", "never relabelled");
});

test("labels: word matching's ceiling still leaves room for all five labels", () => {
  const plain = [-1.5, -0.5, 0, 0.4, 1.2, 1.7];
  const cuts = L.cutsFor(plain, { method: "tfidf", ceiling: 3.6 });
  assert.equal(cuts[0], 1);
  assert.equal(cuts[1], 1.7, "Familiar reaches the strangest plain idea");
  assert.ok(cuts[3] < 3.6, "Uncharted is reachable below the ceiling");
  assert.deepEqual([0.5, 1.5, 2.2, 2.9, 3.6].map((z) => L.labelFor(z, cuts)), ["Crowded", "Familiar", "Fresh", "Rare", "Uncharted"]);
  const emb = L.cutsFor(plain, { method: "embeddings" });
  assert.deepEqual(emb, [1, 1.7, 2.7, 3.7]);
});

test("live path: the idea prompt carries each combination, and a model reply maps back to its cards", async () => {
  const E = load("lib/v2/engine.ts");
  const D = load("lib/v2/deck.ts");
  const { loadPrompt } = load("lib/prompts.ts");
  const { IdeasOutSchema, DeckOutSchema } = load("lib/v2/types.ts");
  const run = E.createRun();
  E.updatePlayer(run, E.SAMPLE_PLAYER);
  E.confirmPlayer(run);
  run.deck = D.toDeck(D.mockDeck(1), 1);
  run.hand = D.firstHand(run.deck);
  const list = D.combos(run.deck, run.hand, [], 1, 6, 0);
  assert.equal(list.length, 6);
  const p = loadPrompt("idea", { player: E.playerText(run.player), level: "L", weeks: 8, data: "video", combos: list.map((c, k) => D.comboText(c, k + 1)).join("\n\n") });
  assert.equal(p.version, "idea.v3.md");
  assert.match(p.user, /- method: ONE line/, "idea.v3 asks for a method line");
  for (const c of list) for (const t of D.comboTitles(c)) assert.ok(p.user.includes(t), `prompt names the ${t} card`);
  assert.match(p.system, /never rate/i, "the generator is told not to judge");
  // a model reply out of order still lands on the right combination
  // a reply without a method still parses (method defaults to ""), one with a method keeps it
  const reply = IdeasOutSchema.parse({ ideas: list.map((_, k) => ({ combo: 6 - k, title: `T${6 - k}`, question: `Q${6 - k}?`, ...(k ? { method: `M${6 - k}` } : {}), whyNew: `W${6 - k}` })) });
  E.applyIdeas(run, list, reply, "claude:test");
  const made = run.ideas.filter((i) => i.source === "ai-draftday");
  made.forEach((i, k) => {
    assert.equal(i.title, `T${k + 1}`);
    assert.equal(i.method, k === 5 ? "" : `M${k + 1}`);
    assert.deepEqual(i.builtFrom, D.comboIds(list[k]));
    assert.equal(i.lane, "claude:test");
  });
  // a live deck with odd reach values is clamped, and cards keep ids
  const deck = D.toDeck(DeckOutSchema.parse({ question: [{ title: "Who wins", text: "x", reach: 7 }], setting: [{ title: "Kabaddi", text: "x", reach: -1 }], method: [{ title: "RD", text: "x", reach: 1.4 }], wildcard: [] }), 2);
  assert.deepEqual(deck.map((c) => [c.id, c.reach]), [["q2-1", 3], ["s2-1", 0], ["m2-1", 1]]);
});

test("live path: a combination the model skipped is left out, never filled with template text", () => {
  const E = load("lib/v2/engine.ts");
  const D = load("lib/v2/deck.ts");
  const run = E.createRun();
  run.deck = D.toDeck(D.mockDeck(1), 1);
  run.hand = D.firstHand(run.deck);
  const list = D.combos(run.deck, run.hand, [], 0, 3, 0);
  E.applyIdeas(run, list, { ideas: [{ combo: 1, title: "A", question: "Q?", whyNew: "W" }, { combo: 3, title: "C", question: "Q?", whyNew: "W" }] }, "claude:test");
  const made = run.ideas.filter((i) => i.source === "ai-draftday");
  assert.deepEqual(made.map((i) => i.title), ["A", "C"]);
  assert.deepEqual(made[1].builtFrom, D.comboIds(list[2]));
});
