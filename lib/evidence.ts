// "Essay evidence": what the run already gives the essay, and what is still missing.
// Pure functions, safe in the browser; the panel and the tests both use them.
import { needsQuestion } from "./novelty.ts";
import { STEPS, maxStep } from "./steps.ts";
import type { Run, Source } from "./types.ts";

export type CardKey = "ideas" | "method" | "iterations" | "chatlog" | "figures" | "literature";

/** One missing piece and how to fix it: go to a step (optionally a tab), run an action, or open a card. */
export interface Fix {
  text: string;
  card: CardKey;
  label: string;
  step?: number;
  tab?: "human";
  action?: "computeNovelty";
  open?: CardKey;
}

export interface EvidenceCard {
  key: CardKey;
  title: string;
  section: string; // where it goes in the essay
  ready: boolean;
  missing: Fix[];
  files: string[]; // export files this card covers
}

export const CARD_FILES: Record<CardKey, string[]> = {
  ideas: ["idea-log.csv"],
  method: ["method.md"],
  iterations: ["iteration-log.md"],
  chatlog: ["chatlog.md"],
  figures: ["figures/court.svg", "figures/court-light.svg", "figures/strip.svg", "figures/strip-dark.svg"],
  literature: ["literature-map.md"],
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Link to a step, but never past the furthest step the human gates have opened. */
function toStep(run: Run, want: number, label?: string): { step: number; label: string } {
  const step = Math.min(want, maxStep(run));
  return { step, label: label && step === want ? label : `Go to ${STEPS[step - 1].name}` };
}

export function unscoredMine(run: Run) {
  return run.ideas.filter((i) => i.source === "human" && !i.parked && needsQuestion(i));
}

export function evidence(run: Run): { cards: EvidenceCard[]; ready: number; total: number; missing: Fix[] } {
  const cards: EvidenceCard[] = [];
  const add = (key: CardKey, title: string, section: string, missing: Fix[]) =>
    cards.push({ key, title, section, ready: missing.length === 0, missing, files: CARD_FILES[key] });

  // Ideas (Section 1, Table 1)
  {
    const m: Fix[] = [];
    const unscored = unscoredMine(run);
    if (!run.ideas.some((i) => i.source === "ai-draftday")) m.push({ text: "No Draft Day ideas yet", card: "ideas", ...toStep(run, 3) });
    if (unscored.length)
      m.push({
        text: `${unscored.length} of my ideas ${unscored.length === 1 ? "has" : "have"} no research question, so ${unscored.length === 1 ? "it is" : "they're"} unscored`,
        card: "ideas",
        ...toStep(run, 3, "Write the questions"),
        tab: "human",
      });
    if (run.ideas.some((i) => i.source === "ai-draftday") && !run.keptConfirmedAt) m.push({ text: "No ideas sent to the scouts yet", card: "ideas", ...toStep(run, 3, "Pick 4") });
    add("ideas", "Ideas", "Section 1 · Table 1", m);
  }

  // How this is measured (Section 2)
  {
    const m: Fix[] = [];
    const nov = run.novelty;
    if (!nov) m.push({ text: "Scores not computed yet: the baseline has not run", card: "method", ...toStep(run, 3) });
    else {
      const stale = run.ideas.filter((i) => !needsQuestion(i) && !nov.points[i.id]).length;
      if (stale) m.push({ text: `${plural(stale, "idea")} ${stale === 1 ? "has" : "have"} no score yet`, card: "method", label: "Recompute σ", action: "computeNovelty" });
    }
    add("method", "How this is measured", "Section 2", m);
  }

  // Iteration log (Section 2.3, Table 3)
  {
    const m: Fix[] = [];
    const noWhy = run.iterations.filter((it) => !it.why.trim()).length;
    if (!run.iterations.length) m.push({ text: "Iteration log is empty", card: "iterations", label: "Add a row", open: "iterations" });
    else if (noWhy) m.push({ text: `${plural(noWhy, "change")} ${noWhy === 1 ? "has" : "have"} no reason yet`, card: "iterations", label: "Write the reasons", open: "iterations" });
    add("iterations", "Iteration log", "Section 2.3 · Table 3", m);
  }

  // Chatlog (Appendix B)
  {
    const m: Fix[] = [];
    if (!run.chatlog.length) m.push({ text: "Chatlog is empty", card: "chatlog", ...toStep(run, 2) });
    else if (!run.chatlog.some((c) => c.step.startsWith("5 Scouts"))) m.push({ text: "No reviewer runs yet", card: "chatlog", ...toStep(run, 5) });
    add("chatlog", "Chatlog", "Appendix B", m);
  }

  // Figures (cover and Figure 5)
  {
    const m: Fix[] = [];
    const hasP = run.novelty && run.ideas.some((i) => i.source === "ai-draftday" && run.novelty?.points[i.id]);
    if (!hasP) m.push({ text: "No figures yet: generate prospects first", card: "figures", ...toStep(run, 3) });
    add("figures", "Figures", "Cover · Figure 5", m);
  }

  // Literature map (References)
  {
    const m: Fix[] = [];
    const plan = run.plan;
    if (!plan) m.push({ text: "No literature map yet", card: "literature", ...toStep(run, 6) });
    else if (!plan.literature.length) m.push({ text: `OpenAlex returned no works (${plan.literatureStatus})`, card: "literature", ...toStep(run, 6) });
    else if (!plan.literature.some((w) => plan.verified[w.openalexId]))
      m.push({ text: `None of the ${plural(plan.literature.length, "OpenAlex work")} is marked verified`, card: "literature", ...toStep(run, 6, "Verify sources") });
    add("literature", "Literature map", "References", m);
  }

  return { cards, ready: cards.filter((c) => c.ready).length, total: cards.length, missing: cards.flatMap((c) => c.missing) };
}

// ---------------------------------------------------------------- summaries shown on the cards

export function sourceCounts(run: Run): Record<Source, number> {
  const out: Record<Source, number> = { human: 0, "ai-plain": 0, "ai-draftday": 0 };
  for (const i of run.ideas) out[i.source]++;
  return out;
}

export function chatlogSummary(run: Run) {
  const byStep = new Map<string, number>();
  const byModel = new Map<string, number>();
  for (const c of run.chatlog) {
    const n = Number(c.step.match(/^(\d)/)?.[1]);
    const step = STEPS[n - 1]?.name ?? "Other";
    byStep.set(step, (byStep.get(step) ?? 0) + 1);
    const model = c.mock && !/sample/i.test(c.model) ? `${c.model} (sample)` : c.model;
    byModel.set(model, (byModel.get(model) ?? 0) + 1);
  }
  // the instruction line: the last line that is not the JSON-format footer or a heading such as "Researcher's brief:"
  const gist = (s: string) => {
    const lines = s.split("\n").map((l) => l.trim().replace(/\s+/g, " ")).filter(Boolean);
    return [...lines].reverse().find((l) => !/^reply as json/i.test(l) && !l.endsWith(":")) ?? lines[0] ?? "";
  };
  const last = run.chatlog
    .slice(-3)
    .reverse()
    .map((c, k) => ({ n: run.chatlog.length - k, step: c.step, line: gist(c.prompt) }));
  return {
    total: run.chatlog.length,
    byStep: STEPS.map((s) => [s.name, byStep.get(s.name) ?? 0] as const).filter(([, v]) => v > 0),
    byModel: [...byModel.entries()].sort((a, b) => b[1] - a[1]),
    last,
  };
}

/** Short, stable fingerprint of export content (FNV-1a), to tell whether a saved export is out of date. */
export function fingerprint(parts: string[]): string {
  let h = 0x811c9dc5;
  for (const s of parts) {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= 0x1f;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
