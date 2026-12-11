// The in-app ranked chart: keepable ideas only, furthest first, parked ideas left out, sources untouched.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const { rankedIdeas } = load("lib/charts.ts");

const run = {
  ideas: [
    { id: "a1", code: "A1", title: "xG model", question: "", source: "ai-plain" },
    { id: "a2", code: "A2", title: "Injury ML", question: "", source: "ai-plain" },
    { id: "p1", code: "P1", title: "7-metre test", question: "q", source: "ai-draftday" },
    { id: "h1", code: "H1", title: "Goalkeeper", question: "q", source: "human" },
    { id: "h2", code: "H2", title: "Pitch invader", question: "q", source: "human", parked: "marketing" },
  ],
  novelty: {
    points: {
      a1: { z: -1, dist: 0.1, angle: 0 },
      a2: { z: 1, dist: 0.2, angle: 1 },
      p1: { z: 2.5, dist: 0.5, angle: 2 },
      h1: { z: 3.4, dist: 0.6, angle: 3 },
      h2: { z: 4, dist: 0.7, angle: 4 },
    },
  },
};

test("ranked view lists prospects and my ideas, furthest first", () => {
  const r = rankedIdeas(run);
  assert.deepEqual(r.rows.map((x) => x.code), ["H1", "P1"]);
  assert.deepEqual(r.rows.map((x) => x.source), ["human", "ai-draftday"]);
  assert.deepEqual(r.baseline.sort(), [-1, 1]);
  assert.equal(r.means["ai-plain"].mean, 0);
  assert.ok(r.min <= -1 && r.max >= 4);
});

test("ranked view is empty before σ is computed", () => {
  assert.equal(rankedIdeas({ ideas: run.ideas }).rows.length, 0);
});

test("furtherThan counts plain-AI ideas closer to the mean", () => {
  const { furtherThan } = load("lib/charts.ts");
  assert.deepEqual(furtherThan(0.5, [-1, 0, 1, 2]), { k: 2, n: 4 });
  assert.deepEqual(furtherThan(9, []), { k: 0, n: 0 });
});
