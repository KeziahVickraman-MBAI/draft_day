// Draft Day v2: the divergence map. After Round 1 my seed branches into other courts, other players and distant fields,
// and the deck is dealt from the directions I keep.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/setup.cjs");
const { runAction, clearRuns } = load("lib/v2/actions.ts");
const E = load("lib/v2/engine.ts");
const D = load("lib/v2/deck.ts");
const { loadPrompt } = load("lib/prompts.ts");
const { toNightFile, readNightFile } = load("lib/v2/nightFile.ts");

async function locked() {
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
  return s;
}
const ids = (run, group) => run.branches.items.filter((i) => (group ? i.group === group : true)).map((i) => i.id);

test("the seed branches into at least six directions across courts, players and fields, all labelled as AI", async () => {
  const s = await locked();
  const r = await s.act("branchSeed");
  assert.equal(r.status, 200);
  const b = s.run.branches;
  assert.ok(b.items.length >= 6);
  for (const g of ["court", "player", "field"]) assert.ok(b.items.some((i) => i.group === g), `${g} directions`);
  assert.ok(b.items.every((i) => i.source === "ai-draftday" && i.title && i.text));
  assert.equal(b.seed, s.run.player.bug, "the centre is my seed in my words, unchanged");
  assert.equal(new Set(b.items.map((i) => i.title.toLowerCase())).size, b.items.length, "no duplicate directions");
  assert.equal(b.confirmedAt, undefined, "drawing the map is not my click");
  const call = s.run.chatlog.find((c) => /branch the seed/.test(c.step));
  assert.ok(call.prompt.includes(s.run.player.bug), "the branch call is given the seed");
  assert.match(call.context, /player card/);
});

test("gate: the deck waits for the map and for my click, on the server", async () => {
  const s = await locked();
  assert.equal((await s.act("dealDeck")).status, 409, "no map yet");
  await s.act("branchSeed");
  assert.equal((await s.act("dealDeck")).status, 409, "map drawn, no click");
  assert.equal((await s.act("dealDeck", { picked: [] })).status, 409, "keep at least one");
  assert.equal((await s.act("dealDeck", { picked: ["nope"] })).status, 409, "unknown direction");
  assert.equal(s.run.deck.length, 0);
  const r = await s.act("dealDeck", { picked: [ids(s.run, "court")[0]] });
  assert.equal(r.status, 200);
  assert.ok(s.run.deck.length > 20);
  assert.ok(s.run.log.some((l) => /Kept 1 of/.test(l.what)), "the choice is logged");
});

test("the kept directions come first in the deck, so the first hand starts away from home", async () => {
  const s = await locked();
  await s.act("branchSeed");
  const court = s.run.branches.items.find((i) => i.group === "court");
  const field = s.run.branches.items.find((i) => i.group === "field");
  await s.act("dealDeck", { picked: [court.id, field.id] });
  const hand = (t) => s.run.deck.find((c) => c.id === s.run.hand[t]);
  assert.equal(hand("setting").title, court.title);
  await s.act("playWildcard", { on: true });
  assert.equal(s.run.deck.find((c) => c.id === s.run.hand.wildcard).title, field.title);
  assert.equal(s.run.deck.find((c) => c.type === "wildcard").text, field.text, "the card carries the direction's own line");
  const deal = s.run.chatlog.find((c) => /2 Deck: deal/.test(c.step));
  assert.ok(deal.prompt.includes(court.title) && deal.prompt.includes(field.title), "the deck call is told which directions were kept");
  assert.match(deal.context, /2 kept directions/);
  // and the ideas dealt from that hand are built from the direction's card
  await s.act("makeIdeas");
  assert.ok(s.run.ideas.some((i) => i.builtFromTitles.includes(court.title)));
});

test("a direction I leave off does not reach the deck prompt", async () => {
  const s = await locked();
  await s.act("branchSeed");
  const [keep, drop] = ids(s.run, "court");
  const dropTitle = s.run.branches.items.find((i) => i.id === drop).title;
  await s.act("dealDeck", { picked: [keep] });
  const deal = s.run.chatlog.find((c) => /2 Deck: deal/.test(c.step));
  assert.ok(!deal.prompt.includes(dropTitle));
});

test("my own direction is labelled human, survives a redraw, and is never rewritten", async () => {
  const s = await locked();
  await s.act("branchSeed");
  assert.equal((await s.act("addMyBranch", { group: "court", title: "" })).status, 409);
  assert.equal((await s.act("addMyBranch", { group: "nowhere", title: "x" })).status, 409);
  assert.equal((await s.act("addMyBranch", { group: "court", title: "Korfball", text: "My own line." })).status, 200);
  const mine = () => s.run.branches.items.filter((i) => i.source === "human");
  assert.deepEqual(mine().map((i) => [i.title, i.text, i.group]), [["Korfball", "My own line.", "court"]]);
  assert.equal((await s.act("addMyBranch", { group: "player", title: "korfball" })).status, 409, "no duplicate titles");
  await s.act("branchSeed");
  assert.equal(mine().length, 1, "kept through a redraw");
  assert.equal(s.run.branches.items.filter((i) => i.source === "ai-draftday").length >= 6, true);
  // dealt in mock mode, a typed direction becomes a setting card too
  await s.act("dealDeck", { picked: mine().map((i) => i.id) });
  assert.equal(s.run.deck.find((c) => c.type === "setting").title, "Korfball");
});

test("a changed player card makes the map stale: branch again before dealing", async () => {
  const s = await locked();
  await s.act("branchSeed");
  await s.act("dealDeck", { picked: ids(s.run) });
  await s.act("reopenPlayer");
  await s.act("updatePlayer", { player: { bug: "Something else bugs me now." } });
  await s.act("confirmPlayer");
  const r = await s.act("dealDeck");
  assert.equal(r.status, 409);
  assert.match(r.body.error, /changed since the map/);
  await s.act("branchSeed");
  assert.equal(s.run.branches.seed, "Something else bugs me now.");
});

test("skipping the map deals from my card as it is, and says so in the log", async () => {
  const s = await locked();
  await s.act("skipBranches");
  assert.equal((await s.act("dealDeck")).status, 200);
  assert.equal(s.run.deck.find((c) => c.id === s.run.hand.setting).title, "Singapore handball");
  assert.ok(s.run.log.some((l) => /Skipped the map/.test(l.what)));
});

test("a night saved before the map existed can still deal again", async () => {
  const s = await locked();
  await s.act("skipBranches");
  await s.act("dealDeck");
  delete s.run.branches;
  const r = await runAction({ action: "dealDeck", runId: s.run.id, snapshot: s.run });
  assert.equal(r.status, 200);
});

test("model directions: too few, or a citation, never make a map", () => {
  const item = (t) => ({ title: t, text: "A plain line about the sport." });
  const mk = (n) => Array.from({ length: n }, (_, k) => item(`Dir ${k}`));
  assert.equal(E.cleanBranches({ court: mk(1), player: mk(1), field: mk(1) }), null, "three is not a map");
  assert.equal(E.cleanBranches({ court: mk(6), player: [], field: [] }), null, "all in one group is not a map");
  const ok = E.cleanBranches({ court: [item("A1"), item("A2")], player: [item("B1"), item("B2")], field: [item("C1"), item("C2")] });
  assert.equal(ok.length, 6);
  const cited = E.cleanBranches({ court: [item("A1"), item("A2")], player: [item("B1"), item("B2")], field: [item("C1"), { title: "Hot hand", text: "As shown by Gilovich et al. (1985), streaks exist." }] });
  assert.equal(cited, null, "the cited direction is dropped, leaving five");
  const dup = E.cleanBranches({ court: [item("Same"), item("same"), item("A2")], player: [item("B1"), item("B2")], field: [item("C1"), item("C2")] });
  assert.equal(dup.length, 6);
  assert.ok(ok.every((b) => b.source === "ai-draftday"));
});

test("live path: the branch prompt carries the seed, forbids sources, and the deck prompt lists the kept directions", () => {
  const p = loadPrompt("branch", { player: "Sport and role: handball", seed: "Keepers decide in a second.", each: 3 });
  assert.equal(p.version, "branch.v1.md");
  assert.ok(p.user.includes("Keepers decide in a second."));
  assert.match(p.system, /never cite/i);
  const d = loadPrompt("deck", { player: "x", directions: "court:\n- Beach handball: spin shots" });
  assert.equal(d.version, "deck.v3.md");
  assert.ok(d.user.includes("Beach handball: spin shots"));
  // a live deck whose cards carry the direction's title is ordered by it; a card that does not match stays put
  const out = { question: [], method: [], setting: [{ title: "A", text: "", reach: 0 }, { title: "beach handball", text: "", reach: 2 }, { title: "C", text: "", reach: 1 }], wildcard: [{ title: "X", text: "", reach: 1 }, { title: "Ecology", text: "", reach: 3 }] };
  const picked = [{ id: "c1", group: "court", title: "Beach handball", text: "", source: "ai-draftday" }, { id: "f1", group: "field", title: "Ecology", text: "", source: "ai-draftday" }];
  const ordered = D.orderByDirections(out, picked);
  assert.deepEqual(ordered.setting.map((c) => c.title), ["beach handball", "A", "C"]);
  assert.deepEqual(ordered.wildcard.map((c) => c.title), ["Ecology", "X"]);
  assert.deepEqual(D.orderByDirections(out, []), out);
});

test("the sample night includes the map; a saved night keeps it and refuses a bad label", async () => {
  clearRuns();
  const run = (await runAction({ action: "sampleNight" })).body.run;
  assert.ok(run.branches.items.length >= 6 && run.branches.confirmedAt && run.branches.picked.length === run.branches.items.length);
  const got = readNightFile(toNightFile(run));
  assert.ok(!got.error, got.error);
  assert.deepEqual(got.run.branches, run.branches);
  run.branches.items[0].source = "human-ish";
  assert.match(readNightFile(toNightFile(run)).error, /direction without a valid source label/);
});
