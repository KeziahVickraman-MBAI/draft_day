// Draft Day v2: save a night to a JSON file and open it again (no session store needed).
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const { runAction, clearRuns } = load("lib/v2/actions.ts");
const { toNightFile, readNightFile, nightFileName } = load("lib/v2/nightFile.ts");

async function sample() {
  clearRuns();
  const r = await runAction({ action: "sampleNight" });
  return r.body.run;
}

test("a saved night opens again unchanged, sources and literature labels intact", async () => {
  const run = await sample();
  const text = toNightFile(run);
  assert.equal(JSON.parse(text).kind, "draft-day-night");
  const got = readNightFile(text);
  assert.ok(!got.error, got.error);
  assert.deepEqual(got.run.ideas.map((i) => [i.code, i.source]), run.ideas.map((i) => [i.code, i.source]));
  assert.deepEqual(got.run.sheet, run.sheet);
  assert.deepEqual(got.run.literature, run.literature);
  assert.equal(got.run.finalPick, run.finalPick);
  assert.match(nightFileName(run, new Date("2026-12-15T00:00:00Z")), /^draft-day-night-2026-12-15-.+-sample\.json$/);
});

test("an opened night wins over an older copy the server still holds", async () => {
  clearRuns();
  let r = await runAction({ action: "create" });
  const id = r.body.run.id;
  const old = JSON.parse(JSON.stringify(r.body.run));
  r = await runAction({ action: "loadSamplePlayer", runId: id, snapshot: r.body.run });
  r = await runAction({ action: "confirmPlayer", runId: id, snapshot: r.body.run }); // server now holds rev 3
  const opened = readNightFile(toNightFile(old)).run; // the file was saved at rev 1
  r = await runAction({ action: "loadSamplePlayer", runId: id, snapshot: opened });
  assert.equal(r.status, 200);
  assert.ok(!r.body.run.player.confirmedAt, "the server used the opened file, not its newer-looking copy");
});

test("files that are not a night are refused with a plain reason", () => {
  assert.match(readNightFile("not json").error, /not JSON/);
  assert.match(readNightFile(JSON.stringify({ kind: "something-else" })).error, /not a Draft Day night/);
  assert.match(readNightFile(JSON.stringify({ version: 1, id: "x" })).error, /v2 night/);
});

test("an idea with a missing or changed source label is refused, never relabelled", async () => {
  const run = await sample();
  run.ideas[0].source = "ai";
  assert.match(readNightFile(toNightFile(run)).error, /source label/);
});

test("an old or trimmed file is filled in, and dangling picks are dropped", async () => {
  const run = await sample();
  const trimmed = { ...run, drafted: [...run.drafted, "gone"], finalPick: "gone", chatlog: undefined, log: undefined, notices: undefined, scouting: undefined };
  const got = readNightFile(JSON.stringify(trimmed));
  assert.ok(!got.error, got.error);
  assert.ok(!got.run.drafted.includes("gone"));
  assert.equal(got.run.finalPick, undefined);
  assert.deepEqual([got.run.chatlog, got.run.log, got.run.notices], [[], [], []]);
  assert.deepEqual(got.run.scouting, {});
});
