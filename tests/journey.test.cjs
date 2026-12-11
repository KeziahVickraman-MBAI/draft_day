// Happy path for all six steps in mock mode, through the same dispatcher the API uses.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const { runAction } = load("lib/actions.ts");
const { clearRuns } = load("lib/store.ts");

async function act(state, action, payload) {
  const r = await runAction({ action, runId: state.run?.id, payload });
  if (r.body.run) state.run = r.body.run;
  return r;
}
const byCode = (run, code) => run.ideas.find((i) => i.code === code);

test("mock mode runs the whole journey with gates", async () => {
  clearRuns();
  const s = {};
  let r = await act(s, "create");
  assert.equal(r.status, 200);
  assert.equal(s.run.mode, "mock");

  // seed: H1–H11 are mine, H11 parked
  const human = s.run.ideas.filter((i) => i.source === "human");
  assert.deepEqual(human.map((i) => i.code), ["H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8", "H9", "H10", "H11"]);
  assert.equal(byCode(s.run, "H11").parked, "marketing");

  // Step 1: brief gate
  assert.equal((await act(s, "confirmBrief")).status, 409, "cannot confirm an empty brief");
  assert.equal((await act(s, "dealCards")).status, 409, "cannot deal before the brief is confirmed");
  await act(s, "loadSampleBrief");
  r = await act(s, "confirmBrief");
  assert.equal(r.body.maxStep, 2);

  // Step 2: four cards, one per family; deal again appends and logs an iteration
  await act(s, "dealCards");
  assert.deepEqual(s.run.cards.map((c) => c.family), ["borrow", "flip", "remove", "move"]);
  assert.equal((await act(s, "generateProspects")).status, 409, "no prospects before a card is picked");
  await act(s, "dealCards");
  assert.equal(s.run.cards.length, 8);
  assert.ok(s.run.iterations.some((i) => i.auto && /again/.test(i.what)));
  r = await act(s, "pickCard", { cardId: s.run.cards[4].id });
  assert.equal(r.body.maxStep, 3);

  // Step 3: baseline 3×10 + P1–P12, σ for every idea
  await act(s, "generateProspects");
  const plain = s.run.ideas.filter((i) => i.source === "ai-plain");
  const pros = s.run.ideas.filter((i) => i.source === "ai-draftday");
  assert.equal(plain.length, 30);
  assert.equal(pros.length, 12);
  assert.deepEqual(pros.map((i) => i.code), Array.from({ length: 12 }, (_, k) => `P${k + 1}`));
  assert.ok(s.run.novelty && s.run.novelty.method === "tfidf");
  // every idea with its own question has σ; my title-only ideas stay "not scored"
  const titleOnly = s.run.ideas.filter((i) => i.source === "human" && i.question.trim().toLowerCase() === i.title.trim().toLowerCase());
  assert.ok(titleOnly.some((i) => i.code === "H3"), "H3 is title-only in the seed");
  for (const i of s.run.ideas) {
    if (titleOnly.includes(i)) assert.equal(s.run.novelty.points[i.id], undefined, `${i.code} is not scored`);
    else assert.ok(Number.isFinite(s.run.novelty.points[i.id].z), `${i.code} has z`);
  }
  const meanZ = (src) => {
    const xs = s.run.ideas.filter((i) => i.source === src && s.run.novelty.points[i.id]).map((i) => s.run.novelty.points[i.id].z);
    return xs.reduce((a, b) => a + b, 0) / xs.length;
  };
  assert.ok(Math.abs(meanZ("ai-plain")) < 1e-9);
  assert.ok(meanZ("ai-draftday") > 1 && meanZ("human") > 1, "pushed and human ideas sit away from the mean");

  // an unscored idea cannot be kept until I write its question
  const h3 = byCode(s.run, "H3");
  assert.equal((await act(s, "toggleKeep", { ideaId: h3.id })).status, 409, "title-only idea cannot be kept");
  assert.equal((await act(s, "setQuestion", { ideaId: h3.id, question: "Netball's rise in Singapore" })).status, 409, "repeating the title is not a question");
  assert.equal((await act(s, "setQuestion", { ideaId: byCode(s.run, "P3").id, question: "Is this mine?" })).status, 409, "only my ideas take a question");
  r = await act(s, "setQuestion", { ideaId: h3.id, question: "Did hosting the 2023 Nations Cup raise netball club registrations in Singapore?" });
  assert.equal(r.status, 200);
  assert.ok(Number.isFinite(s.run.novelty.points[h3.id].z), "H3 is scored once it has a question");
  assert.equal(s.run.novelty.points[h3.id].words, 16);

  // keep gate: max 4, can't keep baseline? (allowed by engine, UI hides it) — test the limit
  for (const c of ["P1", "P2", "P4", "H1"]) await act(s, "toggleKeep", { ideaId: byCode(s.run, c).id });
  assert.equal((await act(s, "toggleKeep", { ideaId: byCode(s.run, "P5").id })).status, 409, "keep up to 4");
  await act(s, "toggleKeep", { ideaId: byCode(s.run, "P2").id }); // un-keep
  r = await act(s, "confirmKeep");
  assert.equal(r.body.maxStep, 4);

  // Step 4: proposals, editable
  await act(s, "draftProposals");
  const p1 = byCode(s.run, "P1").id;
  assert.equal(Object.keys(s.run.proposals).length, 3);
  await act(s, "editProposal", { ideaId: p1, fields: { threat: "My own threat text." } });
  assert.equal(s.run.proposals[p1].threat, "My own threat text.");
  assert.equal(s.run.proposals[p1].editedByMe, true);

  // Step 5: scouts; decision needs a reason
  for (const id of s.run.keptIds) await act(s, "judge", { ideaId: id });
  assert.equal(s.run.judgements.length, 3);
  for (const j of s.run.judgements) {
    assert.equal(j.reviews.length, 4);
    const g = (k) => j.reviews.find((x) => x.scout === k).score;
    assert.equal(j.total, g("methodologist") + g("data") + g("coach") - g("reviewer2"));
    for (const k of ["methodologist", "data", "coach"]) assert.ok(g(k) >= 1 && g(k) <= 10);
    assert.ok(g("reviewer2") >= 0 && g("reviewer2") <= 10);
    assert.equal(j.literatureStatus, "offline");
    assert.equal(j.closest.length, 0, "no works shown when OpenAlex is offline");
  }
  assert.equal((await act(s, "decide", { ideaId: p1, kind: "accept", reason: "" })).status, 409);
  assert.equal((await act(s, "makePlan", { ideaId: p1 })).status, 409, "plan needs a decision");
  // rework → round 2 → decision cleared until I decide again
  await act(s, "judge", { ideaId: p1 });
  assert.equal(s.run.judgements.filter((j) => j.ideaId === p1).length, 2);
  r = await act(s, "decide", { ideaId: p1, kind: "override", reason: "I can hand-code it" });
  assert.equal(r.body.maxStep, 6);
  assert.ok(s.run.iterations.some((i) => /Overrode/.test(i.what)));

  // Step 6: plan
  await act(s, "makePlan", { ideaId: p1 });
  assert.equal(s.run.plan.weeks.length, 8);
  assert.deepEqual(s.run.plan.weeks.map((w) => w.week), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(s.run.plan.literature.length, 0);
  assert.equal((await act(s, "verifySource", { openalexId: "https://openalex.org/W1", checked: true })).status, 409, "can't verify a source OpenAlex never returned");

  // chatlog has every model call in order, all marked mock
  assert.ok(s.run.chatlog.length >= 3 + 1 + 1 + 3 + 16 + 1);
  assert.ok(s.run.chatlog.filter((c) => c.lane === "mock").every((c) => c.mock));
});

test("sources are never relabelled and human ideas only come from me", async () => {
  clearRuns();
  const s = {};
  await act(s, "create");
  await act(s, "loadSampleBrief");
  await act(s, "confirmBrief");
  await act(s, "dealCards");
  await act(s, "pickCard", { cardId: s.run.cards[0].id });
  await act(s, "generateProspects");
  const before = Object.fromEntries(s.run.ideas.map((i) => [i.id, i.source]));
  await act(s, "addHumanIdea", { title: "Shot clock in netball", question: "What would a shot clock do to netball?" });
  await act(s, "pasteBaseline", { text: "1. Match outcome prediction — Can ML beat the odds?\n2. xG model" });
  for (const i of s.run.ideas) if (before[i.id]) assert.equal(i.source, before[i.id]);
  const h12 = s.run.ideas.find((i) => i.code === "H12");
  assert.equal(h12.source, "human");
  assert.equal(h12.lane, "me");
  assert.ok(Number.isFinite(s.run.novelty.points[h12.id].z), "new idea gets σ straight away");
  const pasted = s.run.ideas.filter((i) => i.lane === "chatgpt (pasted)");
  assert.equal(pasted.length, 2);
  assert.ok(pasted.every((i) => i.source === "ai-plain"));
  // every human idea is either seeded (H1–H11) or typed via addHumanIdea
  assert.ok(s.run.ideas.filter((i) => i.source === "human").every((i) => i.lane === "me"));
  assert.ok(s.run.ideas.filter((i) => i.source !== "human").every((i) => i.lane !== "me"));
});

test("a reload restores the run from the browser snapshot", async () => {
  clearRuns();
  const s = {};
  await act(s, "create");
  await act(s, "loadSampleBrief");
  const snapshot = JSON.parse(JSON.stringify(s.run));
  clearRuns(); // server restart
  const lost = await runAction({ action: "confirmBrief", runId: snapshot.id });
  assert.equal(lost.status, 404);
  const back = await runAction({ action: "confirmBrief", runId: snapshot.id, snapshot });
  assert.equal(back.status, 200);
  assert.ok(back.body.run.brief.confirmedAt);
});
