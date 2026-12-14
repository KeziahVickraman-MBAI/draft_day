// Essay evidence panel: readiness, automatic iteration rows (why left to me), export freshness, the zip pack.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { load } = require("./helpers/setup.cjs");
const E = load("lib/engine.ts");
const V = load("lib/evidence.ts");
const X = load("lib/exports.ts");
const Z = load("lib/zip.ts");
const { runAction } = load("lib/actions.ts");
const { clearRuns } = load("lib/store.ts");

async function sampleRun() {
  const run = E.createRun();
  E.loadSampleBrief(run);
  E.confirmBrief(run);
  await E.dealCards(run);
  E.pickCard(run, run.cards[0].id);
  await E.generateProspects(run);
  return run;
}
const byCode = (run, code) => run.ideas.find((i) => i.code === code);
const missing = (ev, card) => ev.missing.filter((m) => m.card === card).map((m) => m.text);

test("readiness names what is missing, with a way to fix each", async () => {
  const fresh = E.createRun();
  const ev0 = V.evidence(fresh);
  assert.equal(ev0.total, 6);
  assert.equal(ev0.ready, 0);
  assert.deepEqual(missing(ev0, "iterations"), ["Iteration log is empty"]);
  // links never point past the gates: nothing is open beyond Brief yet
  assert.ok(ev0.missing.filter((m) => m.step).every((m) => m.step === 1 && /^Go to Brief$/.test(m.label)));

  const run = await sampleRun();
  const ev = V.evidence(run);
  const unscored = V.unscoredMine(run).map((i) => i.code);
  assert.deepEqual(unscored, ["H3", "H4", "H5", "H6", "H7", "H8", "H9", "H10"], "H11 is parked, so it is not nagged about");
  const fixQ = ev.missing.find((m) => /no research question/.test(m.text));
  assert.equal(fixQ.text, "8 of my ideas have no research question, so they're unscored");
  assert.deepEqual([fixQ.step, fixQ.tab, fixQ.label], [3, "human", "Write the questions"]);
  assert.ok(missing(ev, "ideas").includes("No ideas sent to the scouts yet"));
  assert.deepEqual(missing(ev, "chatlog"), ["No reviewer runs yet"]);
  assert.equal(ev.missing.find((m) => m.text === "No reviewer runs yet").step, 3, "Scouts is locked, so the link goes to Prospects");
  assert.deepEqual(missing(ev, "iterations"), ["1 change has no reason yet"], "picking a card is logged, reason left to me");
  assert.deepEqual(missing(ev, "literature"), ["No literature map yet"]);
  assert.equal(ev.ready, 2, "method and figures are ready");
  assert.deepEqual(
    ev.cards.filter((c) => c.ready).map((c) => c.key),
    ["method", "figures"],
  );
});

test("a stale score is fixed by Recompute, which is logged with its effect", async () => {
  const run = await sampleRun();
  // an idea that is scorable but has no point yet (e.g. added while the server was down)
  delete run.novelty.points[byCode(run, "P1").id];
  const fix = V.evidence(run).missing.find((m) => m.card === "method");
  assert.equal(fix.text, "1 idea has no score yet");
  assert.equal(fix.action, "computeNovelty");
  await E.rescore(run);
  assert.equal(V.evidence(run).missing.filter((m) => m.card === "method").length, 0);
  const it = run.iterations.at(-1);
  assert.equal(it.kind, "rescore");
  assert.equal(it.why, "", "why is mine to write");
  assert.match(it.effect, /^Draft Day average [+−]\d\.\dσ → [+−]\d\.\dσ; mine /);
});

test("auto rows: Draft Day writes what changed, never why (unless I typed a reason)", async () => {
  clearRuns();
  const s = {};
  const act = async (action, payload) => {
    const r = await runAction({ action, runId: s.run?.id, payload });
    if (r.body.run) s.run = r.body.run;
    return r;
  };
  await act("create");
  assert.ok(s.run.promptVersions && s.run.promptVersions.prospects, "prompt versions recorded at creation");
  assert.equal(s.run.iterations.length, 0, "first sighting of the prompts is not a change");
  await act("loadSampleBrief");
  await act("confirmBrief");
  assert.equal(s.run.iterations.length, 0, "the first confirmation is not an edit");
  await act("reopenBrief");
  await act("updateBrief", { brief: { question: "Do goalkeepers guess or read?" } });
  await act("confirmBrief");
  assert.equal(s.run.iterations.at(-1).what, "Edited the brief: question");
  await act("dealCards");
  await act("dealCards");
  await act("pickCard", { cardId: s.run.cards[5].id });
  await act("pickCard", { cardId: s.run.cards[5].id });
  await act("customCard", { family: "flip", title: "Reverse the bench", prompt: "Study the players who never get subbed in." });
  const kinds = s.run.iterations.map((i) => i.kind);
  assert.deepEqual(kinds, ["brief", "card", "card", "card"], "re-picking the same card is not logged twice");
  assert.match(s.run.iterations[2].what, /^Picked the Flip card: "/);
  assert.equal(s.run.iterations[3].what, 'Wrote my own Flip card: "Reverse the bench"');
  assert.ok(s.run.iterations.every((i) => i.auto && i.why === ""), "no invented reasons");

  await act("generateProspects");
  for (const c of ["P1", "P7", "P11", "P2"]) await act("toggleKeep", { ideaId: byCode(s.run, c).id });
  await act("confirmKeep");
  await act("reopenProspects");
  await act("confirmKeep");
  assert.equal(s.run.iterations.filter((i) => i.kind === "keep").length, 1, "re-sending the same picks is not a change");
  assert.equal(s.run.iterations.at(-1).what, "Sent P1, P7, P11, P2 to the scouts");

  const p1 = byCode(s.run, "P1").id;
  await act("draftProposals");
  await act("judge", { ideaId: p1 });
  await act("decide", { ideaId: p1, kind: "accept", reason: "The data is public" });
  const d = s.run.iterations.at(-1);
  assert.equal(d.kind, "decision");
  assert.match(d.what, /^Accepted the scouts' verdict on P1 \(total -?\d+\)$/);
  assert.equal(d.why, "The data is public", "my own reason carries over");
  assert.equal(V.evidence(s.run).missing.find((m) => m.card === "chatlog"), undefined, "reviewer runs now in the chatlog");
});

test("a prompt version change is logged on the next click", () => {
  const run = E.createRun();
  E.trackPromptVersions(run, { prospects: "prospects.v1.md", scout: "scout.v1.md" });
  assert.equal(run.iterations.length, 0);
  E.trackPromptVersions(run, { prospects: "prospects.v2.md", scout: "scout.v1.md" });
  assert.equal(run.iterations.length, 1);
  assert.equal(run.iterations[0].what, "Changed the prospects prompt: prospects.v1.md → prospects.v2.md");
  assert.equal(run.iterations[0].why, "");
});

test("exports: fixed stamp gives identical text; fingerprints change only with the data", async () => {
  const run = await sampleRun();
  const a = X.allExports(run, { stamp: "-" });
  const b = X.allExports(run, { stamp: "-" });
  assert.deepEqual(a, b);
  for (const f of Object.values(V.CARD_FILES).flat()) assert.ok(a[f], `${f} exported`);
  assert.match(a["method.md"], /z = \(distance from the mean − μ₀\) \/ σ₀/);
  assert.match(a["method.md"], /\| Baseline ideas \(n\) \| 30 \|/);
  assert.match(a["figures/strip-dark.svg"], /fill="#0e1116"/);
  const fp = (files) => V.fingerprint(V.CARD_FILES.iterations.map((f) => files[f]));
  const before = fp(a);
  E.addIteration(run, { what: "Told it there is no goalkeeper data", why: "", effect: "" });
  assert.notEqual(fp(X.allExports(run, { stamp: "-" })), before);
  // the idea-log preview is the file itself
  const rows = X.ideaLogRows(run);
  const csv = X.ideaLogCsv(run).trim().split("\n");
  assert.equal(csv[0], X.IDEA_LOG_HEADER.join(","));
  assert.equal(rows.length, csv.length - 1);
  assert.equal(rows[2][X.IDEA_LOG_HEADER.indexOf("z")], "not scored", "H3 previews as not scored");
});

test("chatlog summary counts by step and model and shows the last prompts", async () => {
  const run = await sampleRun();
  const s = V.chatlogSummary(run);
  assert.equal(s.total, run.chatlog.length);
  assert.deepEqual(s.byStep.map(([k]) => k), ["Explore", "Prospects"]);
  assert.equal(s.byStep.reduce((a, [, v]) => a + v, 0), s.total);
  assert.equal(s.last.length, 3);
  assert.equal(s.last[0].n, run.chatlog.length, "newest first");
  assert.ok(s.last.every((l) => !l.line.includes("\n")));
});

test("zip: a valid archive any unzip tool can read", () => {
  assert.equal(Z.crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const bytes = Z.zip({ "a.txt": "hello", "figures/b.svg": "<svg/>", "c.bin": new Uint8Array([0, 1, 2, 255]) });
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  assert.equal(dv.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(dv.getUint16(bytes.length - 22 + 10, true), 3);
  // cross-check with the system unzip when there is one
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dd-zip-"));
  const f = path.join(dir, "t.zip");
  fs.writeFileSync(f, bytes);
  try {
    const out = execFileSync("unzip", ["-t", f], { encoding: "utf8" });
    assert.match(out, /No errors detected/);
    assert.equal(execFileSync("unzip", ["-p", f, "figures/b.svg"], { encoding: "utf8" }), "<svg/>");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
