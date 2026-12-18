// Draft Day v2, fix 3 (18 Dec): rework. After the scouts report, a card can be reworked from their notes and judged
// again, blind. Every version stays side by side, and a rise in the meters is flagged: "noise" when the scouts saw
// exactly the same thing, "brief" when the words changed but my player card did not.
// Any text typed "as me" here is obvious placeholder text, never my wording.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const { runAction, clearRuns } = load("lib/v2/actions.ts");
const { blindIdea, scoutContext, playerText } = load("lib/v2/scouts.ts");
const V = load("lib/v2/versions.ts");
const { loadPrompt } = load("lib/prompts.ts");
const { sheetMarkdown } = load("lib/v2/sheet.ts");
const { toNightFile, readNightFile } = load("lib/v2/nightFile.ts");

const Q = "Placeholder test question, not my words, standing in for what I would type?";
const M = "Placeholder test method, not my words.";

async function drafted() {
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
  await s.act("confirmPitch");
  const pts = s.run.measure.points;
  // a Draft Day card the scouts did not love, so the scripted rework has notes to answer
  const ai = s.run.ideas.filter((i) => i.source === "ai-draftday" && pts[i.id]);
  for (const i of ai) {
    await s.act("draftCard", { ideaId: i.id });
    const sc = s.run.scouting[i.id];
    if (sc.takes.some((t) => t.scout !== "reviewer2" && (t.meter === "low" || t.meter === "medium"))) {
      s.card = i.id;
      break;
    }
    await s.act("releaseCard", { ideaId: i.id });
  }
  assert.ok(s.card, "found a Draft Day card with something to rework");
  return s;
}
const byId = (run, id) => run.ideas.find((i) => i.id === id);

// ---------------------------------------------------------------- the flag, on constructed versions

const take = (scout, meter, meter2 = meter) => ({ scout, meter, line: "x", meter2, line2: "x", unstable: meter !== meter2 });
const sc = (meters, extra = {}) => ({
  ideaId: "i",
  takes: [take("methodologist", meters[0]), take("dataScout", meters[1]), take("coach", meters[2]), take("reviewer2", meters[3])],
  lit: { status: "ok", query: "q", url: "", works: [{ title: "Work A" }] },
  lane: "mock",
  at: "t",
  ...extra,
});
const view = (o) => ({ v: 1, title: "T", question: "Q?", method: "M.", whyNew: "", by: "first", brief: "B", ratings: {}, current: false, ...o });

test("flag: the same words and facts with a higher meter is noise; scores are compared per scout, both tries", () => {
  const a = view({ scouting: sc(["medium", "low", "high", "medium"], { context: "C" }) });
  const b = view({ v: 2, scouting: sc(["high", "low", "high", "medium"], { context: "C" }) });
  assert.deepEqual(V.reworkFlag(a, b), { kind: "noise", scouts: ["methodologist"] });
  const d = V.scoutDeltas(a.scouting, b.scouting);
  assert.equal(d.find((x) => x.scout === "methodologist").change, "up");
  assert.equal(d.find((x) => x.scout === "dataScout").change, "same");
  // one try of two higher is still a rise (medium+medium 4 -> medium+high 5)
  const c = view({ v: 2, scouting: { ...sc(["medium", "low", "high", "medium"], { context: "C" }), takes: [take("methodologist", "medium", "high"), ...sc(["medium", "low", "high", "medium"]).takes.slice(1)] } });
  assert.equal(V.reworkFlag(a, c).kind, "noise");
  // falls only: no flag
  assert.equal(V.reworkFlag(b, a), null);
});

test("flag: a scout that could not judge is not comparable, and Reviewer 2 with different works is not noise", () => {
  const a = view({ scouting: sc(["medium", "low", "high", null], { context: "C" }) });
  const b = view({ v: 2, scouting: sc(["medium", "low", "high", "high"], { context: "C" }) });
  assert.equal(V.scoutDeltas(a.scouting, b.scouting).find((x) => x.scout === "reviewer2").change, "n/a");
  assert.equal(V.reworkFlag(a, b), null, "null to high is not a rise");
  const c = view({ scouting: sc(["medium", "low", "high", "low"], { context: "C" }) });
  const d = view({ v: 2, scouting: { ...sc(["medium", "low", "high", "high"], { context: "C" }), lit: { status: "ok", query: "q", url: "", works: [{ title: "Work B" }] } } });
  assert.deepEqual(V.reworkFlag(c, d), { kind: "brief", scouts: ["reviewer2"] }, "new works: a rise, but not noise; the player card is the same");
});

test("flag: new words with the same player card get the milder check; a changed player card gets none", () => {
  const a = view({ scouting: sc(["low", "low", "low", "low"], { context: "C" }) });
  const b = view({ v: 2, method: "A new method.", scouting: sc(["high", "low", "low", "low"], { context: "C" }) });
  assert.deepEqual(V.reworkFlag(a, b), { kind: "brief", scouts: ["methodologist"] });
  assert.match(V.flagText(V.reworkFlag(a, b)), /same player card/);
  assert.equal(V.reworkFlag(a, { ...b, brief: "B2" }), null);
  assert.deepEqual(V.whatChanged(a, b), ["method"]);
  // the same words but a changed player card (time, data, methods the scouts see): not noise
  const c = view({ v: 2, brief: "B2", scouting: sc(["high", "low", "low", "low"], { context: "C2" }) });
  assert.equal(V.reworkFlag(a, c), null);
  assert.match(V.flagText({ kind: "noise", scouts: ["coach"] }), /noise, not improvement/);
});

// ---------------------------------------------------------------- the rework, end to end in mock mode

test("Draft Day rework from the notes: version 1 is frozen beside version 2; code and source never change", async () => {
  const s = await drafted();
  const before = structuredClone(byId(s.run, s.card));
  const sc1 = structuredClone(s.run.scouting[s.card]);
  const r = await s.act("reworkCard", { ideaId: s.card, mode: "model" });
  assert.equal(r.status, 200, r.body.error);
  const idea = byId(s.run, s.card);
  assert.equal(idea.code, before.code);
  assert.equal(idea.source, "ai-draftday");
  assert.equal(idea.by, "model");
  assert.equal(V.versionOf(idea), 2);
  assert.notEqual(idea.method, before.method, "the scripted rework answered the notes");
  const v1 = idea.versions[0];
  assert.equal(v1.v, 1);
  assert.equal(v1.by, "first");
  assert.equal(v1.question, before.question);
  assert.equal(v1.method, before.method);
  assert.deepEqual(v1.scouting.takes, sc1.takes, "what the scouts said about v1 is kept");
  assert.equal(v1.brief, playerText(s.run.player));
  // judged again, blind, on the new words
  const sc2 = s.run.scouting[s.card];
  assert.equal(sc2.v, 2);
  assert.equal(sc2.shown, blindIdea(idea));
  assert.equal(sc2.context, scoutContext(s.run.player));
  assert.ok(s.run.drafted.includes(s.card));
  assert.ok(s.run.measure.points[s.card], "re-measured");
  // the log: what changed, then how the meters moved
  assert.ok(s.run.log.some((l) => l.what === `Reworked ${idea.code}: v1 to v2 (rewritten by Draft Day from the scouts' notes)`));
  const row = s.run.log.find((l) => l.what === `Scouted ${idea.code} v2 (rework)`);
  assert.ok(row, "scouted row");
  assert.match(row.effect, /Against v1: changed the .*method/);
  assert.match(row.effect, /player card unchanged/);
});

test("the rework prompt sees the notes; the scouts never learn it is a rework", async () => {
  const s = await drafted();
  const lines = s.run.scouting[s.card].takes.map((t) => t.line);
  await s.act("reworkCard", { ideaId: s.card, mode: "model" });
  const code = byId(s.run, s.card).code;
  const rw = s.run.chatlog.find((c) => c.step === `4 Draft: rework ${code} from the scouts' notes`);
  assert.ok(rw);
  assert.equal(rw.promptVersion, "rework.v1.md");
  assert.ok(lines.every((l) => rw.prompt.includes(l)), "every scout's note goes into the rework prompt");
  assert.match(rw.context, /scouts' meters and notes/);
  // the scouts asked after the rework (Reviewer 2 waits for the literature check, which is offline in tests)
  const after = s.run.chatlog.slice(s.run.chatlog.indexOf(rw) + 1).filter((c) => c.step.includes(` on ${code}, try`));
  assert.ok(after.length >= 6);
  for (const c of after) {
    assert.ok(!/rework|version|earlier/i.test(c.prompt), "no hint of a rework in a scout prompt");
    assert.ok(lines.every((l) => !c.prompt.includes(l)), "no earlier note in a scout prompt");
    assert.ok(c.prompt.includes(blindIdea(byId(s.run, s.card))), "they see the new version's three lines");
  }
  const p = loadPrompt("rework", { player: "", idea: "", notes: "", weeks: 8, data: "" });
  assert.match(p.system, /never cite papers, authors or datasets by name/);
  assert.match(p.user, /Do not promise anything the player card cannot deliver/);
});

test("my own card: a model may not rework it; I type the new version and it stays mine", async () => {
  const s = await drafted();
  const h = s.run.ideas.find((i) => i.source === "human" && i.code === "H1");
  await s.act("setMyQuestion", { ideaId: h.id, question: Q });
  await s.act("draftCard", { ideaId: h.id });
  const refused = await s.act("reworkCard", { ideaId: h.id, mode: "model" });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /reworked by you, never by a model/);
  assert.equal(byId(s.run, h.id).versions, undefined);
  const r = await s.act("reworkCard", { ideaId: h.id, mode: "me", question: Q, method: M });
  assert.equal(r.status, 200, r.body.error);
  const idea = byId(s.run, h.id);
  assert.equal(idea.source, "human");
  assert.equal(idea.by, "me");
  assert.equal(idea.method, M, "stored exactly as typed");
  assert.equal(idea.title, h.title, "a field I leave as it is stays");
  assert.equal(idea.versions[0].method, "");
  assert.ok(s.run.scouting[idea.id].takes.length === 4);
  // the meters may move; whatever they do, the comparison is logged
  assert.ok(s.run.log.some((l) => l.what === `Scouted H1 v2 (rework)` && /changed the method/.test(l.effect)));
});

test("judge again as it is: the same words get a new version, the literature check is reused, nothing is flagged in mock mode", async () => {
  const s = await drafted();
  const q1 = s.run.scouting[s.card].lit.query;
  const n0 = s.run.chatlog.length;
  await s.act("reworkCard", { ideaId: s.card, mode: "same" });
  const idea = byId(s.run, s.card);
  assert.equal(V.versionOf(idea), 2);
  assert.equal(idea.by ?? "first", "first", "who wrote the words has not changed");
  const views = V.versionsOf(s.run, idea, playerText(s.run.player));
  assert.deepEqual(V.whatChanged(views[0], views[1]), []);
  assert.equal(s.run.scouting[s.card].lit.query, q1);
  assert.ok(!s.run.chatlog.slice(n0).some((c) => /literature|OpenAlex/i.test(c.step)), "no new search");
  // scripted scouts answer the same words the same way: no rise, no flag (live models are where noise shows)
  assert.equal(V.reworkFlag(views[0], views[1]), null);
  assert.ok(s.run.log.some((l) => /same words, judged again/.test(l.what)));
});

test("gates: only scouted team cards; nothing changed is refused; a verdict is never overwritten", async () => {
  const s = await drafted();
  const loose = s.run.ideas.find((i) => i.source === "ai-draftday" && !s.run.drafted.includes(i.id) && s.run.measure.points[i.id]);
  assert.equal((await s.act("reworkCard", { ideaId: loose.id, mode: "model" })).status, 409);
  const same = await s.act("reworkCard", { ideaId: s.card, mode: "me", title: byId(s.run, s.card).title });
  assert.equal(same.status, 409);
  assert.match(same.body.error, /Nothing changed/);
  assert.equal((await s.act("rescout", { ideaId: s.card })).status, 409, "re-asking would overwrite their verdict");
  const r = await runAction({ action: "scoutCard", runId: s.run.id, payload: { ideaId: s.card, force: true } });
  assert.equal(r.status, 409);
  assert.equal(byId(s.run, s.card).versions, undefined);
});

test("a rework clears the final pick and the sheet (they were for the old words)", async () => {
  const s = await drafted();
  await s.act("setFinalPick", { ideaId: s.card });
  await s.act("buildSheet");
  assert.ok(s.run.sheet);
  await s.act("reworkCard", { ideaId: s.card, mode: "model" });
  assert.equal(s.run.finalPick, undefined);
  assert.equal(s.run.sheet, undefined);
  assert.ok(s.run.notices.some((n) => /no longer your final pick/.test(n)));
  // pick it again and the sheet lists every version
  await s.act("setFinalPick", { ideaId: s.card });
  await s.act("buildSheet");
  const md = sheetMarkdown(s.run);
  assert.match(md, /## Versions \(reworked 1 time; this sheet is for v2\)/);
  assert.match(md, /\*\*v1\*\* \(dealt by Draft Day\)/);
  assert.match(md, /\*\*v2\*\* \(Draft Day rework; changed the /);
});

test("background scouting: the new version is tagged, so a late verdict on the old one can be told apart", async () => {
  const s = await drafted();
  await s.act("reworkCard", { ideaId: s.card, mode: "same", scout: false });
  // no verdict yet; the literature check is offline in tests, so it is cleared and searched again
  const stub = s.run.scouting[s.card];
  assert.equal(stub?.takes.length ?? 0, 0);
  if (stub) assert.equal(stub.v, 2);
  const r = await runAction({ action: "scoutCard", runId: s.run.id, snapshot: s.run, payload: { ideaId: s.card } });
  assert.equal(r.status, 200);
  assert.equal(r.body.patch.scouting.v, 2);
  assert.ok(r.body.patch.log.some((l) => /v2 \(rework\)/.test(l.what)));
});

test("editing a scouted idea of mine in Round 3 keeps the judged version too", async () => {
  const s = await drafted();
  const h = s.run.ideas.find((i) => i.source === "human" && i.code === "H1");
  await s.act("setMyQuestion", { ideaId: h.id, question: Q });
  await s.act("draftCard", { ideaId: h.id });
  const takes = structuredClone(s.run.scouting[h.id].takes);
  await s.act("setMyQuestion", { ideaId: h.id, question: Q, method: M });
  const idea = byId(s.run, h.id);
  assert.equal(idea.versions.length, 1);
  assert.deepEqual(idea.versions[0].scouting.takes, takes);
  assert.equal(idea.by, "me");
  assert.ok(s.run.notices.some((n) => /now version 2/.test(n)));
});

test("night file: versions survive a round trip; a damaged one is dropped", async () => {
  const s = await drafted();
  await s.act("reworkCard", { ideaId: s.card, mode: "model" });
  const back = readNightFile(toNightFile(s.run));
  assert.ok(back.run);
  assert.deepEqual(byId(back.run, s.card).versions, byId(s.run, s.card).versions);
  const bad = structuredClone(s.run);
  byId(bad, s.card).versions.push({ v: "two" }, null);
  byId(bad, s.card).by = "someone";
  const fixed = readNightFile(JSON.stringify(bad)).run;
  assert.equal(byId(fixed, s.card).versions.length, 1);
  assert.equal(byId(fixed, s.card).by, undefined);
});

test("the example night shows one rework, with no leftover notice", async () => {
  clearRuns();
  const r = await runAction({ action: "sampleNight" });
  assert.equal(r.status, 200);
  const reworked = r.body.run.ideas.filter((i) => i.versions?.length);
  assert.equal(reworked.length, 1);
  assert.equal(reworked[0].source, "ai-draftday");
  assert.equal(r.body.run.scouting[reworked[0].id].v, 2);
  assert.ok(r.body.run.sheet, "the final pick still has its sheet");
});

// ---------------------------------------------------------------- with a literature check that answered

/** Put an answered (empty) literature check on the card, as if the APIs had replied, and send it as the browser copy. */
async function withAnsweredLit(s) {
  const snap = structuredClone(s.run);
  snap.scouting[s.card].lit = { status: "empty", query: "seeded search", url: "", works: [], sources: [{ source: "OpenAlex", status: "empty", n: 0 }] };
  snap.rev = (snap.rev ?? 0) + 1000;
  s.act = async (action, payload) => {
    const r = await runAction({ action, runId: s.run.id, snapshot: s.snap ?? s.run, payload });
    s.snap = undefined;
    if (r.body.run) s.run = r.body.run;
    return r;
  };
  s.snap = snap;
}

test("same words, answered literature: the check is reused, Reviewer 2 judges both versions, and the comparison is real", async () => {
  const s = await drafted();
  await withAnsweredLit(s);
  await s.act("reworkCard", { ideaId: s.card, mode: "same" });
  const idea = byId(s.run, s.card);
  const sc2 = s.run.scouting[s.card];
  assert.equal(sc2.v, 2);
  assert.equal(sc2.lit.query, "seeded search", "the literature check was carried over, not run again");
  assert.ok(sc2.takes.find((t) => t.scout === "reviewer2").meter, "Reviewer 2 judged v2");
  const views = V.versionsOf(s.run, idea, playerText(s.run.player));
  assert.equal(views[0].scouting.lit.query, "seeded search");
  // v1 was judged while the APIs were off, so Reviewer 2 had no meter then: not comparable, never a rise
  assert.equal(V.scoutDeltas(views[0].scouting, views[1].scouting).find((d) => d.scout === "reviewer2").change, "n/a");
  assert.equal(V.reworkFlag(views[0], views[1]), null, "scripted scouts: same words, same meters");
  // had v1 been judged lower on these same words, the rise would be noise
  const lowered = structuredClone(views[0]);
  lowered.scouting.takes = lowered.scouting.takes.map((t) => (t.scout === "coach" || t.scout === "reviewer2" ? { ...t, meter: "low", meter2: "low" } : t));
  const f = V.reworkFlag(lowered, views[1]);
  assert.equal(f.kind, "noise");
  assert.ok(f.scouts.includes("reviewer2"), "the same closest works, so a Reviewer 2 rise counts as noise too");
});

test("background, answered literature: the stub keeps the check and the version tag; the patch carries v2", async () => {
  const s = await drafted();
  await withAnsweredLit(s);
  await s.act("reworkCard", { ideaId: s.card, mode: "same", scout: false });
  const stub = s.run.scouting[s.card];
  assert.equal(stub.takes.length, 0);
  assert.equal(stub.v, 2);
  assert.equal(stub.lit.query, "seeded search");
  const r = await runAction({ action: "scoutCard", runId: s.run.id, snapshot: s.run, payload: { ideaId: s.card } });
  assert.equal(r.body.patch.scouting.v, 2);
  assert.equal(r.body.patch.scouting.lit.query, "seeded search");
});

test("a verdict on other words is never taken as the current one (a Round 3 edit before the scouts reply)", () => {
  const idea = { title: "T", question: "Q?", method: "", versions: undefined };
  const sc = { v: 1, shown: blindIdea(idea) };
  assert.equal(V.judgedNow(sc, idea), true);
  assert.equal(V.judgedNow(sc, { ...idea, method: "Edited." }), false, "same version number, other words");
  assert.equal(V.judgedNow({ v: 1 }, { ...idea, versions: [{}] }), false, "older version");
  assert.equal(V.judgedNow({}, idea), true, "a scouting from before 18 Dec has neither tag and is kept");
});

test("check the literature again: while the APIs don't answer nothing changes (no version stacks up); an answered check can't be retried", async () => {
  const s = await drafted();
  assert.equal(s.run.scouting[s.card].lit.status, "offline", "tests run with the literature APIs off");
  for (let k = 0; k < 3; k++) await s.act("retryLiterature", { ideaId: s.card });
  assert.equal(byId(s.run, s.card).versions, undefined);
  assert.ok(s.run.notices.some((n) => /Still no answer/.test(n)));
  await withAnsweredLit(s);
  const r = await s.act("retryLiterature", { ideaId: s.card });
  assert.equal(r.status, 409);
});
