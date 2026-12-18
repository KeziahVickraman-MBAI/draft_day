// Draft Day v2, fix 2 (18 Dec): fair judging. The pitch rates the topic (title) and the question (question + method)
// separately, each like for like against Everyone's pick, and every scout sees the full question and method, blind.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const { runAction, clearRuns } = load("lib/v2/actions.ts");
const E = load("lib/v2/engine.ts");
const D = load("lib/v2/deck.ts");
const { blindIdea } = load("lib/v2/scouts.ts");
const { questionText, topicText, ideaText } = load("lib/novelty.ts");
const { loadPrompt } = load("lib/prompts.ts");
const { sheetMarkdown } = load("lib/v2/sheet.ts");
const { toNightFile, readNightFile } = load("lib/v2/nightFile.ts");

async function toPitch() {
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
  await s.act("makeIdeas");
  await s.act("loadEssayIdeas");
  return s;
}
const h1 = (run) => run.ideas.find((i) => i.source === "human" && i.code === "H1");

test("the texts: topic is the title alone, question is question + method without the title; ideaText is unchanged", () => {
  const i = { title: "Topic words", question: "Question words?", method: "Method words." };
  assert.equal(topicText(i), "Topic words");
  assert.equal(questionText(i), "Question words? Method words.");
  assert.equal(questionText({ ...i, method: "" }), "Question words?");
  assert.equal(ideaText(i), "Topic words. Question words?", "v1, echoes, spread and literature keep title + question");
});

test("Everyone's pick (baseline.v2) is the same plain prompt with a method line; v1 keeps baseline.v1", async () => {
  const p = loadPrompt("baseline2");
  assert.equal(p.version, "baseline.v2.md");
  assert.match(p.user, /^Give me 10 sports-analytics research paper ideas\./, "the request itself is unchanged");
  assert.match(p.user, /"method"/);
  assert.equal(loadPrompt("baseline").version, "baseline.v1.md", "v1 untouched");
  const s = await toPitch();
  const plain = s.run.ideas.filter((i) => i.source === "ai-plain");
  assert.equal(plain.length, 30);
  assert.ok(plain.every((i) => i.method && i.method.length > 20), "every plain idea carries a method");
  assert.ok(s.run.chatlog.some((c) => c.promptVersion === "baseline.v2.md"), "the chatlog records the version");
});

test("two ratings, each with its own mean and spread; the question rating drives the pitch", async () => {
  const s = await toPitch();
  const m = s.run.measure;
  assert.equal(m.basis, "question+method");
  assert.ok(m.topic, "topic rating present");
  assert.equal(m.plainWithMethod, 30);
  assert.deepEqual(Object.keys(m.topic.points).sort(), Object.keys(m.points).sort(), "every placed idea has both ratings");
  assert.notEqual(m.topic.mu0, m.mu0, "separate baselines");
  for (const p of [m, m.topic]) assert.equal(p.cuts.length, 4);
  const ai = s.run.ideas.filter((i) => i.source === "ai-draftday");
  assert.ok(ai.length && ai.every((i) => i.method && !m.points[i.id].noMethod), "Draft Day cards carry a method from their method card");
  // the seed ideas are mine: no method is ever written for them
  for (const i of s.run.ideas.filter((x) => x.source === "human")) {
    assert.ok(!i.method, `${i.code} has no method until I write one`);
    if (m.points[i.id]) {
      assert.equal(m.points[i.id].noMethod, true);
      // a method never counts on one side only: a card without one meets the plain questions alone, with their own cuts
      assert.deepEqual(m.points[i.id].cuts, m.questionOnly.cuts);
    }
  }
  for (const i of ai) assert.equal(m.points[i.id].cuts, undefined, "a card with a method uses the main cuts");
  assert.notEqual(m.questionOnly.mu0, m.mu0);
});

test("a night whose Everyone's pick has no methods (before 18 Dec) rates every card on its question alone", async () => {
  const s = await toPitch();
  const run = JSON.parse(JSON.stringify(s.run));
  for (const i of run.ideas) if (i.source === "ai-plain") delete i.method;
  await E.measure(run);
  const m = run.measure;
  assert.equal(m.plainWithMethod, 0);
  assert.deepEqual(m.cuts, m.questionOnly.cuts, "the main rating is the question-only one");
  const ai = run.ideas.find((i) => i.source === "ai-draftday");
  assert.ok(ai.method, "the card has a method");
  assert.equal(m.points[ai.id].noMethod, undefined, "it states a method, it just cannot be compared");
  assert.equal(m.points[ai.id].cuts, undefined);
});

test("the ratings move independently: a method moves only the question rating, a title only the topic rating", async () => {
  const s = await toPitch();
  const id = h1(s.run).id;
  const before = { q: s.run.measure.points[id].z, t: s.run.measure.topic.points[id].z };
  // placeholder text: the tests never write my real questions
  await s.act("setMyQuestion", { ideaId: id, question: "Placeholder test question, not my words, standing in for what I would type?", method: "Placeholder test method, not my words." });
  const after = { q: s.run.measure.points[id].z, t: s.run.measure.topic.points[id].z };
  assert.notEqual(after.q, before.q, "question rating moved");
  assert.ok(Math.abs(after.t - before.t) < 1e-9, "topic rating did not: the title is the same");
  assert.equal(s.run.measure.points[id].noMethod, undefined);
});

test("editing my idea: my words are stored verbatim, logged with both ratings, and only for my own ideas", async () => {
  const s = await toPitch();
  const idea = h1(s.run);
  const q = "Placeholder test question, not my words, standing in for what I would type?";
  const method = "Placeholder test method, not my words.";
  const r = await s.act("setMyQuestion", { ideaId: idea.id, question: q, method, whyNew: "Placeholder why-new line." });
  assert.equal(r.status, 200);
  const now = h1(s.run);
  assert.equal(now.question, q);
  assert.equal(now.method, method);
  assert.equal(now.source, "human", "never relabelled");
  assert.equal(now.title, idea.title, "the title is not touched");
  const row = s.run.log.at(-1);
  assert.match(row.what, /^Wrote my own question and method for H1/);
  assert.match(row.effect, /Before: topic \w+, question \w+ \(no method\)\. After: topic \w+, question \w+$/);
  assert.equal(row.why, "", "the why is mine to write");
  // repeating the title is not a question; an AI card is not mine to edit
  assert.equal((await s.act("setMyQuestion", { ideaId: idea.id, question: idea.title })).status, 409);
  const ai = s.run.ideas.find((i) => i.source === "ai-draftday");
  assert.equal((await s.act("setMyQuestion", { ideaId: ai.id, question: "Something else entirely about handball keepers?" })).status, 409);
  // saving the same words again changes nothing
  const n = s.run.log.length;
  await s.act("setMyQuestion", { ideaId: idea.id, question: q, method, whyNew: "Placeholder why-new line." });
  assert.equal(s.run.log.length, n);
});

test("scouts see the full question and method, in the same three lines for every idea", async () => {
  assert.equal(blindIdea({ title: "T", question: "Q?", method: "M." }), "Title: T\nQuestion: Q?\nMethod: M.");
  assert.equal(blindIdea({ title: "T", question: "Q?" }), "Title: T\nQuestion: Q?\nMethod: not stated");
  assert.equal(loadPrompt("scout2", { name: "x", ask: "x", lens: "x", low: "", medium: "", high: "", context: "", idea: "", extra: "" }).version, "scout.v3.md");
  const s = await toPitch();
  await s.act("confirmPitch");
  const idea = h1(s.run);
  await s.act("setMyQuestion", { ideaId: idea.id, question: "Placeholder test question, not my words, standing in for what I would type?", method: "Placeholder test method, not my words." });
  const ai = s.run.ideas.find((i) => i.source === "ai-draftday" && s.run.measure.points[i.id]);
  await s.act("draftCard", { ideaId: idea.id });
  await s.act("draftCard", { ideaId: ai.id });
  const calls = s.run.chatlog.filter((c) => /^4 Draft: .* try [12]/.test(c.step));
  assert.ok(calls.length >= 12);
  for (const c of calls) {
    assert.match(c.context, /title, question and method \(never its source\)/);
    assert.match(c.prompt, /Title: .*\nQuestion: .*\nMethod: .+/);
    assert.match(c.prompt, /not the topic in general/, "told to judge the question as written");
    assert.ok(!/\b(H1|human|ai-draftday|my idea)\b/.test(c.prompt), "still blind");
  }
  assert.ok(calls.some((c) => c.prompt.includes("Method: Placeholder test method, not my words.")), "my method reached the scouts");
  assert.ok(calls.some((c) => c.prompt.includes(`Method: ${ai.method}`)), "the AI card's method reached the scouts");
});

test("changing a scouted idea clears its scouting, final pick and sheet: they judged the old words", async () => {
  const s = await toPitch();
  await s.act("confirmPitch");
  const idea = h1(s.run);
  await s.act("setMyQuestion", { ideaId: idea.id, question: "Placeholder test question, not my words, standing in for what I would type?" });
  await s.act("draftCard", { ideaId: idea.id });
  assert.ok(s.run.scouting[idea.id]);
  await s.act("setFinalPick", { ideaId: idea.id });
  await s.act("buildSheet");
  assert.ok(s.run.sheet);
  await s.act("setMyQuestion", { ideaId: idea.id, question: "Placeholder test question, not my words, standing in for what I would type?", method: "Placeholder test method, not my words." });
  assert.equal(s.run.scouting[idea.id], undefined);
  assert.equal(s.run.finalPick, undefined);
  assert.equal(s.run.sheet, undefined);
  assert.ok(s.run.drafted.includes(idea.id), "it stays in my team");
  assert.ok(s.run.notices.some((n) => /H1 changed/.test(n)));
  // the scouts can be asked again on the new words
  await s.act("rescout", { ideaId: idea.id });
  assert.equal(s.run.scouting[idea.id].takes.length, 4);
  assert.equal(s.run.scouting[idea.id].saw, "title+question+method");
  // a why-new edit alone does not clear the scouts: they never see it
  await s.act("setMyQuestion", { ideaId: idea.id, question: h1(s.run).question, method: h1(s.run).method, whyNew: "New line." });
  assert.ok(s.run.scouting[idea.id]);
});

test("generator prompts ask for a method; combos and the sheet carry it", async () => {
  assert.equal(loadPrompt("idea", { player: "", level: "", weeks: 8, data: "", combos: "" }).version, "idea.v3.md");
  assert.match(loadPrompt("merge", { player: "", a: "", b: "", weeks: 8, data: "" }).user, /- method: ONE line/);
  const s = await toPitch();
  await s.act("confirmPitch");
  const ai = s.run.ideas.filter((i) => i.source === "ai-draftday" && s.run.measure.points[i.id]).slice(0, 2);
  for (const i of ai) await s.act("draftCard", { ideaId: i.id });
  await s.act("mergeCards", { a: ai[0].id, b: ai[1].id });
  const merged = s.run.ideas.find((i) => i.mergedFrom);
  assert.ok(merged.method, "the combo has a method");
  assert.ok(s.run.measure.topic.points[merged.id], "and both ratings");
  await s.act("setFinalPick", { ideaId: merged.id });
  await s.act("buildSheet");
  const sheetCall = s.run.chatlog.find((c) => c.step === "5 Reference sheet");
  assert.match(sheetCall.prompt, /\nMethod: .+/);
  const md = sheetMarkdown(s.run);
  assert.match(md, /\*\*Method\.\*\* .+/);
  assert.match(md, /On the pitch: topic \*\*\w+\*\*, question \*\*\w+\*\*/);
});

test("mock composer: a method line from the method card, never for my ideas", () => {
  const deck = D.toDeck(D.mockDeck(1), 1);
  const hand = D.firstHand(deck);
  const [c] = D.combos(deck, hand, [], 0, 1, 0);
  const out = D.composeIdea(c);
  assert.ok(out.method.startsWith(c.method.text.replace(/[.?]$/, "")));
  assert.ok(D.ESSAY_IDEAS.every((h) => !("method" in h)), "the seed holds my words only");
});

test("night files: a method survives the round trip; a night from before 18 Dec (no topic rating) still opens", async () => {
  const s = await toPitch();
  const idea = h1(s.run);
  await s.act("setMyQuestion", { ideaId: idea.id, question: "Placeholder test question, not my words, standing in for what I would type?", method: "Placeholder test method, not my words." });
  const back = readNightFile(toNightFile(s.run));
  assert.equal(back.run.ideas.find((i) => i.code === "H1").method, "Placeholder test method, not my words.");
  assert.ok(back.run.measure.topic);
  const old = JSON.parse(JSON.stringify(s.run));
  delete old.measure.topic;
  delete old.measure.basis;
  for (const i of old.ideas) delete i.method;
  old.ideas[0].method = 42; // damaged
  const opened = readNightFile(JSON.stringify(old));
  assert.ok(opened.run, "opens");
  assert.equal(opened.run.ideas[0].method, undefined, "a non-text method is dropped");
  // re-measuring an old night adds the topic rating
  const re = await E.measure(opened.run);
  assert.ok(re.measure.topic);
});
