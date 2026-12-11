const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const N = load("lib/novelty.ts");

test("z-score formula: baseline averages 0σ and a far idea is positive", () => {
  const vecs = [[1, 0, 0], [0.9, 0.1, 0], [0.95, 0, 0.05], [1, 0.05, 0.05], [0, 0, 1]];
  const isBase = [true, true, true, true, false];
  const s = N.computeNovelty(vecs, isBase);
  const baseZ = s.z.slice(0, 4);
  const mean = baseZ.reduce((a, b) => a + b, 0) / baseZ.length;
  assert.ok(Math.abs(mean) < 1e-9, "baseline mean z should be 0");
  assert.ok(s.z[4] > 3, "an orthogonal idea should sit several σ out");
  // recompute by hand for one point
  const c = N.centroid(vecs.slice(0, 4));
  const d = N.cosineDistance(vecs[4], c);
  assert.ok(Math.abs((d - s.mu0) / s.sigma0 - s.z[4]) < 1e-9);
  assert.equal(s.angle.length, 5);
});

test("needs at least two baseline ideas", () => {
  assert.throws(() => N.computeNovelty([[1, 0]], [true]));
});

test("TF-IDF vectors are unit length and share vocabulary", () => {
  const { vectors, vocab } = N.tfidfVectors(["Expected goals model", "Expected goals and finishing", "Men's netball competitive balance"]);
  assert.equal(vectors.length, 3);
  for (const v of vectors) assert.ok(Math.abs(N.norm(v) - 1) < 1e-9);
  assert.ok(vocab.includes("goal"));
  assert.ok(N.cosineDistance(vectors[0], vectors[1]) < N.cosineDistance(vectors[0], vectors[2]));
});

test("formatSigma", () => {
  assert.equal(N.formatSigma(2.71), "+2.7σ");
  assert.equal(N.formatSigma(-1.04), "−1.0σ");
});
