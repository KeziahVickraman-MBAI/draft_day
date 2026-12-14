// Exports that feed the essay. Pure functions: used in the browser (downloads) and the server (save to ./exports).
import { FAMILIES } from "../config/cards.ts";
import { chartPoints, courtSvg, sig, stripSvg } from "./charts.ts";
import { LOW_CONFIDENCE_WORDS, lowConfidence, needsQuestion, wordCount } from "./novelty.ts";
import { formatWork } from "./openalex.ts";
import type { Run, Source } from "./types.ts";

function csvCell(v: unknown): string {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const IDEA_LOG_HEADER = [
  "code", "source", "lane", "title", "question", "card", "parked", "in_baseline", "kept",
  "z", "dist", "rigour", "feasibility", "usefulness", "reviewer2_penalty", "total", "judge_rounds",
  "decision", "decision_reason", "created_at", "scored_words", "low_confidence",
] as const;

/** The rows of idea-log.csv as plain strings, in file order (the panel previews these). */
export function ideaLogRows(run: Run): string[][] {
  return run.ideas.map((i) => {
    const card = run.cards.find((c) => c.id === i.cardId);
    const unscored = needsQuestion(i);
    const pt = unscored ? undefined : run.novelty?.points[i.id];
    const js = run.judgements.filter((j) => j.ideaId === i.id);
    const j = js[js.length - 1];
    const s = (id: string) => j?.reviews.find((r) => r.scout === id)?.score ?? "";
    const d = run.decisions[i.id];
    return [
      i.code, i.source, i.lane, i.title, i.question,
      card ? `${FAMILIES[card.family].label}: ${card.title}` : "",
      i.parked ?? "", i.source === "ai-plain" ? (i.inBaseline ? "yes" : "no") : "",
      run.keptIds.includes(i.id) ? "yes" : "",
      unscored ? "not scored" : pt ? pt.z.toFixed(3) : "", pt ? pt.dist.toFixed(4) : "",
      s("methodologist"), s("data"), s("coach"), s("reviewer2"), j ? j.total : "", js.length || "",
      d?.kind ?? "", d?.reason ?? "", i.createdAt,
      unscored ? "" : wordCount(i), unscored ? "" : lowConfidence(i) ? "yes" : "",
    ].map((v) => (v === undefined || v === null ? "" : String(v)));
  });
}

export function ideaLogCsv(run: Run): string {
  return [IDEA_LOG_HEADER.join(","), ...ideaLogRows(run).map((r) => r.map(csvCell).join(","))].join("\n") + "\n";
}

export function chatlogMd(run: Run): string {
  const out: string[] = [
    `# Draft Day chatlog`,
    ``,
    `Run \`${run.id}\` · started ${run.createdAt} · mode: ${run.mode} · lanes: ${run.lanes.join(", ")}`,
    ``,
    `Every prompt and response in order. Entries marked *mock* are scripted sample data, not model output.`,
    ``,
  ];
  run.chatlog.forEach((c, n) => {
    out.push(
      `## ${n + 1}. ${c.step}`,
      ``,
      `- **Time:** ${c.at}`,
      `- **Lane / model:** ${c.lane} · ${c.model}${c.mock ? " · *mock*" : ""}`,
      `- **Settings:** ${c.settings}`,
      `- **Prompt version:** ${c.promptVersion}`,
      ...(c.note ? [`- **Note:** ${c.note}`] : []),
      ``,
      ...(c.system ? ["**System**", "", "```text", c.system, "```", ""] : []),
      `**Prompt**`,
      ``,
      "```text",
      c.prompt,
      "```",
      ``,
      `**Response**`,
      ``,
      "```text",
      c.response,
      "```",
      ``,
    );
  });
  return out.join("\n");
}

export function iterationLogMd(run: Run, stamp = new Date().toISOString()): string {
  const out = [
    `# Iteration log`,
    ``,
    `What I changed, why, and the effect (essay Table 3). Rows marked *auto* were recorded by Draft Day when I clicked; the rest I typed.`,
    ``,
    `| Round | What I changed | Why | Effect on the ideas |`,
    `|---|---|---|---|`,
  ];
  const cell = (s: string) => (s || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  run.iterations.forEach((it, i) => {
    out.push(`| ${i + 1} | ${cell(it.what)}${it.auto ? " *(auto)*" : ""} | ${cell(it.why)} | ${cell(it.effect)} |`);
  });
  if (!run.iterations.length) out.push(`| – | (nothing recorded yet) | | |`);
  out.push(``, `_Exported ${stamp} from run ${run.id}._`, ``);
  return out.join("\n");
}

export function literatureMd(run: Run): string {
  if (!run.plan) return "# Literature map\n\nNo plan yet.\n";
  const out = [
    `# Literature map`,
    ``,
    `Every work below was returned by OpenAlex in this session. Ticked = I checked it against the original.`,
    ``,
  ];
  for (const w of run.plan.literature) {
    out.push(`- [${run.plan.verified[w.openalexId] ? "x" : " "}] ${formatWork(w)} ${w.doi ?? w.openalexId} _(search: "${w.query}")_`);
  }
  if (!run.plan.literature.length) out.push(`(OpenAlex returned nothing: ${run.plan.literatureStatus})`);
  return out.join("\n") + "\n";
}

export interface Measurement {
  n: number;
  mu0: number;
  sigma0: number;
  method: "embeddings" | "tfidf";
  model: string;
  lanes: string[]; // model lanes that produced the baseline
  scored: number;
  low: number; // scores built from fewer than LOW_CONFIDENCE_WORDS words
  means: { source: Source; label: string; n: number; mean: number | null }[];
  computedAt: string;
}

const GROUPS: { source: Source; label: string }[] = [
  { source: "ai-plain", label: "Plain prompt" },
  { source: "ai-draftday", label: "Draft Day" },
  { source: "human", label: "Mine" },
];

/** The numbers behind the novelty index, as the strip chart and the essay's Section 2 use them. */
export function measurement(run: Run): Measurement | null {
  const nov = run.novelty;
  if (!nov) return null;
  const pts = chartPoints(run);
  const scoredIdeas = run.ideas.filter((i) => nov.points[i.id] && !needsQuestion(i));
  return {
    n: nov.n,
    mu0: nov.mu0,
    sigma0: nov.sigma0,
    method: nov.method,
    model: nov.method === "embeddings" ? nov.model : "TF-IDF cosine (fallback)",
    lanes: [...new Set(run.ideas.filter((i) => i.source === "ai-plain" && i.inBaseline).map((i) => i.lane))],
    scored: scoredIdeas.length,
    low: scoredIdeas.filter((i) => lowConfidence(i)).length,
    means: GROUPS.map((g) => {
      const zs = pts.filter((p) => p.source === g.source).map((p) => p.z);
      return { ...g, n: zs.length, mean: zs.length ? zs.reduce((a, b) => a + b, 0) / zs.length : null };
    }),
    computedAt: nov.computedAt,
  };
}

export function methodMd(run: Run): string {
  const m = measurement(run);
  const out = [
    `# How the novelty index is measured`,
    ``,
    `z = (distance from the mean − μ₀) / σ₀`,
    ``,
    `1. **Baseline.** The plain prompt "Give me 10 sports-analytics research paper ideas." runs 3 times per model lane with no brief. These ai-plain ideas are the mean.`,
    `2. **Embed** every idea (title + one-sentence research question). Centroid c = mean of the baseline vectors.`,
    `3. For baseline ideas, cosine distance to c gives mean μ₀ and standard deviation σ₀.`,
    `4. For any idea x: z = (dist(x, c) − μ₀) / σ₀. Baseline ideas average 0σ by construction.`,
    `5. Ideas with no research question of their own are not scored. Scores built from fewer than ${LOW_CONFIDENCE_WORDS} words are flagged low confidence.`,
    ``,
  ];
  if (!m) return out.concat(`_Not computed yet: the baseline has not run._`, ``).join("\n");
  out.push(
    `## This run`,
    ``,
    `| Input | Value |`,
    `|---|---|`,
    `| Distance | ${m.model} |`,
    `| Baseline ideas (n) | ${m.n} |`,
    `| Baseline lanes | ${m.lanes.join(", ") || "–"} |`,
    `| μ₀ | ${m.mu0.toFixed(4)} |`,
    `| σ₀ | ${m.sigma0.toFixed(4)} |`,
    `| Scored ideas | ${m.scored} |`,
    `| Low confidence (< ${LOW_CONFIDENCE_WORDS} words) | ${m.low} |`,
    `| Computed | ${m.computedAt} |`,
    ``,
    `## Average σ by group (parked ideas left out)`,
    ``,
    `| Group | n | Average |`,
    `|---|---|---|`,
    ...m.means.map((g) => `| ${g.label} | ${g.n} | ${g.mean === null ? "–" : sig(g.mean)} |`),
    ``,
  );
  return out.join("\n");
}

/**
 * Every essay export. `stamp` fixes the "Exported …" line, so two calls with the same stamp and the same data
 * give identical text (the panel uses that to tell whether an export is out of date).
 */
export function allExports(run: Run, opts: { stamp?: string } = {}): Record<string, string> {
  const pts = chartPoints(run);
  const files: Record<string, string> = {
    "idea-log.csv": ideaLogCsv(run),
    "method.md": methodMd(run),
    "iteration-log.md": iterationLogMd(run, opts.stamp),
    "chatlog.md": chatlogMd(run),
    "literature-map.md": literatureMd(run),
  };
  if (run.novelty) {
    const o = { mu0: run.novelty.mu0, sigma0: run.novelty.sigma0, method: run.novelty.model };
    files["figures/court.svg"] = courtSvg(pts, o);
    files["figures/court-light.svg"] = courtSvg(pts, { ...o, theme: "light" });
    files["figures/strip.svg"] = stripSvg(pts);
    files["figures/strip-dark.svg"] = stripSvg(pts, { theme: "dark" });
  }
  return files;
}
