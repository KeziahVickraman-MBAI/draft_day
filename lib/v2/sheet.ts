// Round 5: the reference sheet as Markdown. Pure, so the browser can build the download.
// Sources come only from the literature check stored with the scouting (six APIs, each work labelled); model text that looks like a
// citation is marked [unverified].
import { flagUnverified } from "../citations.ts";
import { formatWork } from "../openalex.ts";
import { LABEL_MEANING } from "./labels.ts";
import { SCOUTS, playerText } from "./scouts.ts";
import { flagText, previousJudged, reworkFlag, scoutShort, versionsOf, whatChanged } from "./versions.ts";
import type { LitWork } from "../types.ts";
import type { RunV2 } from "./types.ts";

export const checked = (t: string) => flagUnverified(t).map((s) => (s.unverified ? `[unverified: ${s.text}]` : s.text)).join("");
export const workUrl = (w: LitWork) => w.url || (w.doi ? (w.doi.startsWith("http") ? w.doi : `https://doi.org/${w.doi}`) : w.openalexId);
export const searchedNames = (lit: { sources?: { source: string; status: string }[] }) => {
  const answered = (lit.sources ?? []).filter((x) => x.status !== "offline").map((x) => x.source);
  return answered.length ? answered.join(", ") : "the literature APIs";
};

export function sheetMarkdown(run: RunV2): string {
  const sh = run.sheet;
  if (!sh) return "";
  const idea = run.ideas.find((i) => i.id === sh.ideaId);
  if (!idea) return "";
  const sc = run.scouting[sh.ideaId];
  const lit = sc?.lit;
  const label = run.measure?.points[idea.id]?.label;
  const date = new Date(sh.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const lines: string[] = [];
  const list = (xs: string[]) => xs.map((x) => `- ${checked(x)}`);
  lines.push(`# ${idea.source === "human" ? idea.title : checked(idea.title)}`, "", `**Research question.** ${idea.source === "human" ? idea.question : checked(idea.question)}`, "", `**Method.** ${idea.method?.trim() ? (idea.source === "human" ? idea.method.trim() : checked(idea.method.trim())) : "not stated"}`, "");
  lines.push(`*Draft Day reference sheet, ${date}. Idea ${idea.code}${idea.source === "human" ? " (my own idea)" : idea.mergedFrom ? ` (combo of ${idea.mergedFrom.join(" + ")})` : " (dealt by Draft Day)"}.${run.sample ? " Sample data." : ""}*`, "");
  const p = run.player;
  const dataName = { none: "no data yet", video: "video I can code", public: "public stats", club: "club access" } as const;
  lines.push("## Who is asking", "");
  if (p.sport) lines.push(`- **Sport and role:** ${p.sport}`);
  if (p.place) lines.push(`- **Where I play:** ${p.place}`);
  lines.push(`- **Data I can get:** ${p.data.length ? p.data.map((d) => dataName[d]).join(", ") : "not given"}`);
  if (p.methods) lines.push(`- **Methods I know:** ${p.methods}`);
  lines.push(`- **Time:** ${p.weeks} weeks`);
  if (p.bug) lines.push(`- **What bugs me:** ${p.bug}`);
  lines.push("");
  lines.push("## Why it's not the obvious paper", "");
  if (idea.whyNew) lines.push(checked(idea.whyNew), "");
  const topic = run.measure?.basis === "question+method" ? run.measure.topic?.points[idea.id]?.label : undefined;
  if (label) lines.push(`On the pitch: ${topic ? `topic **${topic}**, question ` : ""}**${label}** (${LABEL_MEANING[label].toLowerCase()}).`, "");
  lines.push("## Closest existing work", "", checked(sh.closestNote), "");
  if (lit?.status === "offline") lines.push("Not checked: most of the literature APIs did not answer. This does not mean nothing close exists.", "");
  else if (!lit?.works.length) lines.push(`The literature search (${(lit?.sources ?? []).filter((x) => x.status !== "offline").map((x) => x.source).join(", ") || "all APIs"}) returned nothing for "${lit?.query ?? ""}".`, "");
  else {
    for (const w of lit.works) lines.push(`- ${formatWork(w)} <${workUrl(w)}> (via ${w.source ?? "OpenAlex"})`);
    lines.push("", `Searched for "${lit.query}" across ${searchedNames(lit)}. Only works these APIs returned in this session are listed.`, "");
  }
  if (sh.searchTerms?.length) lines.push(`**Searches to run next** (phrases suggested by ${sh.lane === "mock" ? "Draft Day" : "the model"}, not sources): ${checked(sh.searchTerms.map((t) => `"${t}"`).join(" · "))}`, "");
  lines.push("## Data", "", "What exists (check each before relying on it):", ...list(sh.dataExists), "", "What I'd have to collect:", ...list(sh.dataCollect), "");
  lines.push("## Method and identification", "", checked(sh.method), "", checked(sh.identification), "");
  if (sh.expected) lines.push(`**What I expect.** ${checked(sh.expected)}`, "");
  if (sh.nullResult) lines.push(`**If there is no effect.** ${checked(sh.nullResult)}`, "");
  lines.push("## First three steps (next two weeks)", "", ...sh.steps.map((s, k) => `${k + 1}. ${checked(s)}`), "");
  if (sh.milestones?.length) lines.push(`## Milestones to week ${p.weeks}`, "", ...list(sh.milestones), "");
  lines.push("## Biggest risk and how to test it early", "", `**Risk.** ${checked(sh.risk)}`, "", `**Early test.** ${checked(sh.riskTest)}`, "");
  if (sh.ethics?.length) lines.push("## Ethics and permissions", "", ...list(sh.ethics), "");
  lines.push("## Questions for my supervisor", "", ...list(sh.supervisorQuestions), "");
  if (sc?.takes.length) {
    lines.push(`## What the scouts said (blind: ${sc.saw ? "title, question and method" : "title and question only"}; never who wrote it)`, "");
    for (const t of sc.takes) {
      const def = SCOUTS.find((s) => s.id === t.scout)!;
      lines.push(`- **${def.name}** (${def.meterName}: ${t.meter ?? "not checked"}${t.unstable ? `, unstable: second try ${t.meter2}` : ""}). ${checked(t.line)}`);
    }
    lines.push("");
  }
  if (idea.versions?.length) {
    const views = versionsOf(run, idea, playerText(run.player));
    lines.push(`## Versions (reworked ${views.length - 1} time${views.length > 2 ? "s" : ""}; this sheet is for v${views.length})`, "");
    views.forEach((v, k) => {
      const prev = previousJudged(views, k);
      const f = prev ? reworkFlag(prev, v) : null;
      const who = idea.source === "human" ? "my words" : v.by === "me" ? "edited by me" : v.by === "model" ? "Draft Day rework" : "dealt by Draft Day";
      const changed = k > 0 ? whatChanged(views[k - 1], v) : [];
      const meters = v.scouting ? v.scouting.takes.map((t) => `${scoutShort(t.scout)} ${t.meter ?? "not checked"}`).join(", ") : "not judged";
      const txt = (x: string) => (idea.source === "human" ? x : checked(x));
      lines.push(`- **v${v.v}** (${who}${k > 0 ? `; ${changed.length ? `changed the ${changed.join(", ")}` : "same words, judged again"}` : ""}). ${txt(v.question)} Method: ${v.method ? txt(v.method) : "not stated"}. Scouts: ${meters}.${f ? ` **Flag:** ${flagText(f)}` : ""}`);
    });
    lines.push("");
  }
  lines.push("---", "", `Built from: ${idea.source === "human" ? "my own idea" : idea.builtFromTitles.length ? idea.builtFromTitles.join(", ") : idea.mergedFrom ? `a combo of ${idea.mergedFrom.join(" + ")}` : "Draft Day"}. Written by ${sh.lane === "mock" ? "sample data (no model)" : sh.lane}.`);
  return lines.join("\n");
}
