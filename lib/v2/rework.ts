// Round 4 rework (18 Dec): rework a scouted card using the scouts' notes, then let the scouts judge it again, blind.
//  - My own cards: I type the new version; nothing is suggested and no model writes it.
//  - Draft Day cards: either I edit it by hand, or the model rewrites it from the notes (rework.v1).
//  - Either card: "judge again as it is" re-asks the scouts on unchanged words, which is how noise shows up.
// The earlier version, with its words, ratings and scouting, is frozen beside the new one. The card keeps its code and
// its source; who wrote each version's words is recorded on the version. The scouts are never told it is a rework:
// they see the same three lines as for any card, with no earlier meters, notes or version number.
import { ask } from "../llm.ts";
import { needsQuestion } from "../novelty.ts";
import { loadPrompt } from "../prompts.ts";
import { buildSheet, literature, meterNote, needPitch, scout, setFinalPick, updateSpread } from "./draft.ts";
import { GateError, change, laneFor, logChat, measure, playerText, ratingText } from "./engine.ts";
import { SCOUTS, blindIdea } from "./scouts.ts";
import { ReworkOutSchema, type IdeaCard, type MergeOut, type PlayerCard, type RunV2, type Scouting } from "./types.ts";
import { archiveVersion, compareText, versionOf } from "./versions.ts";

export type ReworkMode = "me" | "model" | "same";

const clean = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : undefined);

/** The scouts' notes as the rework prompt sees them: meter and line per scout (the second try too when it differed). */
export function notesText(sc: Scouting): string {
  return sc.takes
    .map((t) => {
      const name = SCOUTS.find((s) => s.id === t.scout)!.name;
      const second = t.unstable ? ` Asked again, they said ${t.meter2 ?? "not checked"}: ${t.line2}` : "";
      return `- ${name}: ${t.meter ?? "not checked"}. ${t.line}${second}`;
    })
    .join("\n");
}

/**
 * Mock rework, scripted from the notes so the sample shows the loop. Each change fits the card: a comparison is added
 * only if the method names none, and a data change only if the method is not already built on video or records the
 * player card has. Names no paper and no dataset.
 */
export function mockRework(idea: IdeaCard, sc: Scouting, p: PlayerCard): MergeOut {
  const weak = (id: string) => {
    const t = sc.takes.find((x) => x.scout === id);
    return t?.meter === "low" || t?.meter === "medium";
  };
  let question = idea.question.trim().replace(/[?.]+$/, "");
  let method = (idea.method ?? "").trim().replace(/[.;]+$/, "");
  const add: string[] = [];
  const text = `${question} ${method}`;
  if (weak("methodologist") && !/compar|control|before and after|synthetic|twin/i.test(text))
    add.push("the comparison is the same teams in otherwise similar situations where this did not change");
  if (weak("dataScout") && !/video|film|hand-cod/i.test(method) && p.data.includes("public")) add.push("using published match reports only, so no permission is needed");
  else if (weak("dataScout") && /video|film|hand-cod/i.test(method)) add.push("coding one season first and counting the events in week one");
  if (add.length) method = [method, ...add].filter(Boolean).join("; ");
  if (weak("coach") && !/coach|selection|train/i.test(question)) question += ", and what should a coach do differently";
  return { title: idea.title, question: `${question}?`, method: method ? `${method}.` : "", whyNew: idea.whyNew };
}

/**
 * Rework a drafted, scouted card and send it back to the scouts. opts.scout=false: the browser asks them in the
 * background (the card has no takes, so it is queued at once).
 */
export async function reworkCard(run: RunV2, ideaId: string, mode: ReworkMode, input: { title?: unknown; question?: unknown; method?: unknown; whyNew?: unknown } = {}, opts: { scout?: boolean } = {}): Promise<RunV2> {
  needPitch(run);
  const idea = run.ideas.find((i) => i.id === ideaId);
  if (!idea || !run.drafted.includes(ideaId)) throw new GateError("Only cards in your team can be reworked.");
  const sc = run.scouting[ideaId];
  if (!sc?.takes.length) throw new GateError("Let the scouts see it first: a rework starts from their notes.");
  if (!["me", "model", "same"].includes(mode)) throw new GateError("Unknown kind of rework.");

  let next = { title: idea.title, question: idea.question, method: idea.method ?? "", whyNew: idea.whyNew };
  if (mode === "model") {
    if (idea.source === "human") throw new GateError("Your own ideas are reworked by you, never by a model.");
    const lane = laneFor(run);
    const res = await ask<MergeOut>({
      step: `4 Draft: rework ${idea.code} from the scouts' notes`,
      lane,
      prompt: loadPrompt("rework", {
        player: playerText(run.player),
        idea: `${blindIdea(idea)}${idea.whyNew ? `\nWhy it's new: ${idea.whyNew}` : ""}`,
        notes: notesText(sc),
        weeks: run.player.weeks,
        data: run.player.data.join(", ") || "not given",
      }),
      schema: ReworkOutSchema,
      purpose: "ideas",
      timeoutMs: 120_000,
      mock: () => mockRework(idea, sc, run.player),
    });
    logChat(run, res.entry, "player card + the card's title, question, method and why it's new + the scouts' meters and notes on it", false);
    if (res.fellBack) {
      run.notices.push(`The model call failed, so ${idea.code} was not reworked. Try again (details in the chatlog).`);
      return run;
    }
    next = {
      title: clean(res.data.title, 120) || idea.title,
      question: clean(res.data.question, 500) || idea.question,
      method: clean(res.data.method, 400) ?? "",
      whyNew: clean(res.data.whyNew, 300) ?? idea.whyNew,
    };
  } else if (mode === "me") {
    // my words, exactly as typed (spaces tidied); a field I leave out stays as it was
    next = {
      title: clean(input.title, 120) ?? next.title,
      question: clean(input.question, 500) ?? next.question,
      method: clean(input.method, 400) ?? next.method,
      whyNew: clean(input.whyNew, 300) ?? next.whyNew,
    };
    if (!next.title) throw new GateError("Give the idea a title.");
    if (needsQuestion(next)) throw new GateError("Write a full research question, not the title again.");
  }

  const same = next.title === idea.title && next.question === idea.question && next.method === (idea.method ?? "") && next.whyNew === idea.whyNew;
  if (mode === "model" && same) {
    run.notices.push(`Draft Day returned ${idea.code} unchanged, so nothing was reworked.`);
    return run;
  }
  if (mode !== "same" && same) throw new GateError("Nothing changed. To ask the scouts again on the same words, use “Judge again as it is”.");
  const before = { ratings: ratingText(run, ideaId), scouts: meterNote(run, ideaId), v: versionOf(idea) };
  archiveVersion(run, idea, playerText(run.player));
  const searchAgain = next.title !== idea.title || next.question !== idea.question || sc.lit.status === "offline";
  Object.assign(idea, next);
  if (!same) idea.by = mode === "model" ? "model" : "me";
  // the literature search is reused when the title and question are unchanged (it is built from them); else run again
  if (searchAgain) delete run.scouting[ideaId];
  else run.scouting[ideaId] = { ...sc, takes: [], at: new Date().toISOString(), v: versionOf(idea) };
  if (run.finalPick === ideaId) {
    run.finalPick = undefined;
    run.notices.push(`${idea.code} is now version ${versionOf(idea)}, so it is no longer your final pick. Pick it again once the scouts report.`);
  }
  if (run.sheet?.ideaId === ideaId) run.sheet = undefined;
  await measure(run);
  await updateSpread(run);
  const how = same ? "same words, judged again" : mode === "model" ? "rewritten by Draft Day from the scouts' notes" : "rewritten by me";
  change(run, `Reworked ${idea.code}: v${before.v} to v${versionOf(idea)} (${how})`, `Before: ${before.ratings || "not on the pitch"}; scouts: ${before.scouts}. After: ${ratingText(run, ideaId) || "not on the pitch"}; scouts asked again${opts.scout === false ? " in the background" : ""}`);
  if (opts.scout !== false && (await scout(run, idea))) {
    change(run, `Scouted ${idea.code} v${versionOf(idea)} (rework)`, `Scouts: ${meterNote(run, ideaId)}. ${compareText(run, idea, playerText(run.player))}`);
  }
  return run;
}

/**
 * "Check the literature again" on a judged card whose literature check got no answer. Only if the APIs answer now do the
 * scouts look again (all four, with the works in hand), and then the first verdict is kept as the earlier version: same
 * words, judged again. If they still don't answer, nothing changes, so repeated clicks never stack versions.
 */
export async function retryLiterature(run: RunV2, ideaId: string, opts: { scout?: boolean } = {}): Promise<RunV2> {
  needPitch(run);
  const idea = run.ideas.find((i) => i.id === ideaId);
  if (!idea || !run.drafted.includes(ideaId)) throw new GateError("Only cards in your team are scouted.");
  const sc = run.scouting[ideaId];
  if (!sc?.takes.length) throw new GateError("Let the scouts see it first.");
  if (sc.lit.status !== "offline") throw new GateError("The literature check already answered for this card.");
  const { lit } = await literature(run, idea);
  if (lit.status === "offline") {
    run.notices.push(`Still no answer from the literature APIs for ${idea.code}, so nothing changed. Try again later.`);
    return run;
  }
  const v0 = versionOf(idea);
  archiveVersion(run, idea, playerText(run.player));
  run.scouting[ideaId] = { ...sc, lit, takes: [], at: new Date().toISOString(), v: versionOf(idea) };
  if (run.sheet?.ideaId === ideaId) run.sheet = undefined;
  change(run, `Checked the literature again for ${idea.code}: v${v0} to v${versionOf(idea)} (same words, judged again with the literature)`, `${lit.status === "ok" ? `${lit.works.length} works found` : "the search found nothing close"}; scouts asked again${opts.scout === false ? " in the background" : ""}`);
  if (opts.scout !== false && (await scout(run, idea))) {
    change(run, `Scouted ${idea.code} v${versionOf(idea)} (rework)`, `Scouts: ${meterNote(run, ideaId)}. ${compareText(run, idea, playerText(run.player))}`);
  }
  return run;
}

/**
 * The finished example night shows one rework: a Draft Day card in the team rewritten from its notes and re-judged.
 * If that card is the final pick, it is picked again and its sheet rebuilt, so the sheet shows both versions.
 */
export async function sampleRework(run: RunV2): Promise<RunV2> {
  const notes = (i: IdeaCard) => run.scouting[i.id]?.takes.some((t) => t.scout !== "reviewer2" && (t.meter === "low" || t.meter === "medium"));
  const team = run.drafted.map((id) => run.ideas.find((i) => i.id === id)!).filter((i) => i.source === "ai-draftday" && notes(i));
  const card = team.find((i) => i.id !== run.finalPick) ?? team[0];
  if (!card) return run;
  const wasFinal = run.finalPick === card.id;
  await reworkCard(run, card.id, "model");
  run.notices = run.notices.filter((n) => !n.includes("unchanged, so nothing was reworked") && !n.includes("no longer your final pick"));
  if (wasFinal && run.scouting[card.id]?.takes.length) {
    setFinalPick(run, card.id);
    await buildSheet(run);
  }
  return run;
}
