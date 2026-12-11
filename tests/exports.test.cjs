const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const E = load("lib/engine.ts");
const X = load("lib/exports.ts");
const C = load("lib/charts.ts");

async function sampleRun() {
  const run = E.createRun();
  E.loadSampleBrief(run);
  E.confirmBrief(run);
  await E.dealCards(run);
  E.pickCard(run, run.cards[0].id);
  await E.generateProspects(run);
  return run;
}

test("idea-log.csv has one row per idea with source and z", async () => {
  const run = await sampleRun();
  const csv = X.ideaLogCsv(run).trim().split("\n");
  assert.equal(csv.length, run.ideas.length + 1);
  assert.match(csv[0], /^code,source,lane,title,question,card,parked,in_baseline,kept,z,/);
  assert.ok(csv.some((l) => l.startsWith("H1,human,me,")));
  assert.ok(csv.some((l) => l.startsWith("P1,ai-draftday,mock,")));
  assert.ok(csv.some((l) => l.startsWith("A1,ai-plain,mock,")));
});

test("chatlog.md and iteration-log.md are written in order", async () => {
  const run = await sampleRun();
  E.addIteration(run, { what: "Told it there is no goalkeeper data", why: "Test ideation without data", effect: "More hand-coding ideas" });
  const md = X.chatlogMd(run);
  assert.match(md, /^# Draft Day chatlog/);
  assert.ok(md.indexOf("deal cards") < md.indexOf("baseline run 1"));
  assert.match(md, /Give me 10 sports-analytics research paper ideas\./);
  const it = X.iterationLogMd(run);
  assert.match(it, /\| 1 \| Told it there is no goalkeeper data \| Test ideation without data \| More hand-coding ideas \|/);
});

test("figures: court and strip SVGs carry every labelled idea", async () => {
  const run = await sampleRun();
  const files = X.allExports(run);
  for (const f of ["figures/court.svg", "figures/strip.svg", "figures/court-light.svg"]) {
    assert.match(files[f], /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    assert.match(files[f], /<\/svg>$/);
  }
  const pts = C.chartPoints(run);
  // my title-only ideas are "not scored", so they are left off the figures
  const N = load("lib/novelty.ts");
  assert.equal(pts.length, run.ideas.filter((i) => !N.needsQuestion(i)).length);
  for (const p of pts.filter((p) => p.source !== "ai-plain")) assert.ok(files["figures/court.svg"].includes(`>${p.code}</text>`), `${p.code} labelled on court`);
  assert.match(files["figures/court.svg"], /1σ<\/text>[\s\S]*2σ<\/text>[\s\S]*3σ<\/text>/);
  assert.match(files["figures/strip.svg"], /Plain-prompt AI \(A\)[\s\S]*Draft Day prospects \(P\)[\s\S]*My ideas, no AI \(H\)/);
  assert.equal((files["figures/strip.svg"].match(new RegExp(C.GOLD, "g")) || []).length, 3, "one gold mean tick per row");
});

test("idea log marks title-only ideas as not scored and flags short texts", async () => {
  const run = await sampleRun();
  const csv = X.ideaLogCsv(run).trim().split("\n");
  const head = csv[0].split(",");
  const row = (code) => csv.find((l) => l.startsWith(code + ","));
  assert.ok(row("H3").includes(",not scored,"), "H3 has no question yet");
  assert.equal(head.at(-1), "low_confidence");
  assert.ok(/,\d+,$/.test(row("P1")), "P1 has a word count and is not low confidence");
});

test("chart labels are escaped", () => {
  const svg = C.stripSvg([{ code: "H<1>", title: "a & b", source: "human", z: 1, dist: 0.5, angle: 0 }]);
  assert.ok(svg.includes("H&lt;1&gt;"));
  assert.ok(!svg.includes("H<1>"));
});
