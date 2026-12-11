// Exports that feed the essay. Pure functions: used in the browser (downloads) and the server (save to ./exports).
import { FAMILIES } from "../config/cards.ts";
import { chartPoints, courtSvg, stripSvg } from "./charts.ts";
import { lowConfidence, needsQuestion, wordCount } from "./novelty.ts";
import { formatWork } from "./openalex.ts";
import type { Run } from "./types.ts";

function csvCell(v: unknown): string {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function ideaLogCsv(run: Run): string {
  const header = [
    "code", "source", "lane", "title", "question", "card", "parked", "in_baseline", "kept",
    "z", "dist", "rigour", "feasibility", "usefulness", "reviewer2_penalty", "total", "judge_rounds",
    "decision", "decision_reason", "created_at", "scored_words", "low_confidence",
  ];
  const rows = run.ideas.map((i) => {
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
    ].map(csvCell).join(",");
  });
  return [header.join(","), ...rows].join("\n") + "\n";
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

export function iterationLogMd(run: Run): string {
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
  out.push(``, `_Exported ${new Date().toISOString()} from run ${run.id}._`, ``);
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

export function allExports(run: Run): Record<string, string> {
  const pts = chartPoints(run);
  const files: Record<string, string> = {
    "idea-log.csv": ideaLogCsv(run),
    "chatlog.md": chatlogMd(run),
    "iteration-log.md": iterationLogMd(run),
    "literature-map.md": literatureMd(run),
  };
  if (run.novelty) {
    const opts = { mu0: run.novelty.mu0, sigma0: run.novelty.sigma0, method: run.novelty.model };
    files["figures/court.svg"] = courtSvg(pts, opts);
    files["figures/court-light.svg"] = courtSvg(pts, { ...opts, theme: "light" });
    files["figures/strip.svg"] = stripSvg(pts);
  }
  return files;
}
