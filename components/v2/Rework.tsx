"use client";
// Round 4 rework (18 Dec): rework a scouted card from the scouts' notes, and every version side by side.
import { useState } from "react";
import { needsQuestion } from "@/lib/novelty.ts";
import { SCOUTS, playerText } from "@/lib/v2/scouts.ts";
import type { IdeaCard } from "@/lib/v2/types.ts";
import { flagText, previousJudged, reworkFlag, scoutDeltas, versionOf, versionsOf, whatChanged, type VersionView } from "@/lib/v2/versions.ts";
import { Button, Checked, LabelChip, MeterBar } from "./bits";
import type { Ctx2 } from "./DraftNight";

const input = "w-full rounded-lg border border-ink/20 bg-white px-3 py-2 text-[15px] focus:border-accent focus:outline-none";


/** Whose words a version is, in plain English. */
function author(idea: IdeaCard, v: VersionView): string {
  if (idea.source === "human") return "my words";
  if (v.by === "me") return "Draft Day card, edited by me";
  if (v.by === "model") return "Draft Day rework";
  return idea.mergedFrom ? "Draft Day combo" : "dealt by Draft Day";
}
/** Instrument Serif italic only for my own words: a version of my own idea. */
const mineClass = (idea: IdeaCard) => (idea.source === "human" ? "mine" : "");

/** The rework form on a team card. The scouts' notes are just above it on the card. */
export function ReworkPanel({ ctx, idea, onClose }: { ctx: Ctx2; idea: IdeaCard; onClose: () => void }) {
  const { act, busy } = ctx;
  const [title, setTitle] = useState(idea.title);
  const [q, setQ] = useState(idea.question);
  const [method, setMethod] = useState(idea.method ?? "");
  const [why, setWhy] = useState(idea.whyNew);
  const n = versionOf(idea);
  const changed = title.trim() !== idea.title || q.trim() !== idea.question || method.trim() !== (idea.method ?? "") || why.trim() !== idea.whyNew;
  const mine = idea.source === "human";
  const send = async (mode: "me" | "model" | "same") => {
    const payload = mode === "me" ? { ideaId: idea.id, mode, title, question: q, method, whyNew: why } : { ideaId: idea.id, mode };
    if (await act("reworkCard", payload)) onClose();
  };
  const f = mine ? "mine" : "";
  return (
    <form
      className="mt-3 space-y-2 rounded-xl bg-wash p-3"
      aria-label={`Rework ${idea.code}`}
      onSubmit={(e) => {
        e.preventDefault();
        void send("me");
      }}
    >
      <p className="text-sm font-bold">
        Rework {idea.code}: version {n} to {n + 1}
      </p>
      <p className="text-xs text-muted">
        Use the scouts&rsquo; notes above. Version {n} and what they said about it stay beside the new one. The scouts then judge the new version blind: they are not told it is a rework and never see their earlier notes.
      </p>
      <label htmlFor={`rt-${idea.id}`} className="block text-sm font-semibold">
        Title
      </label>
      <input id={`rt-${idea.id}`} className={`${input} ${f}`} value={title} onChange={(e) => setTitle(e.target.value)} />
      <label htmlFor={`rq-${idea.id}`} className="block text-sm font-semibold">
        Research question
      </label>
      <textarea id={`rq-${idea.id}`} rows={3} className={`${input} ${f}`} value={q} onChange={(e) => setQ(e.target.value)} />
      <label htmlFor={`rm-${idea.id}`} className="block text-sm font-semibold">
        Method <span className="font-normal text-muted">(one line: the design and the data)</span>
      </label>
      <textarea id={`rm-${idea.id}`} rows={2} className={`${input} ${f}`} value={method} onChange={(e) => setMethod(e.target.value)} />
      <label htmlFor={`rw-${idea.id}`} className="block text-sm font-semibold">
        Why it&rsquo;s new
      </label>
      <input id={`rw-${idea.id}`} className={`${input} ${f}`} value={why} onChange={(e) => setWhy(e.target.value)} />
      {!mine ? <p className="text-xs text-muted">If you edit it here, the card stays a Draft Day card and this version is marked &ldquo;edited by me&rdquo;.</p> : null}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" kind="secondary" disabled={!changed || !title.trim() || needsQuestion({ title, question: q }) || busy !== null} busy={busy === "reworkCard"}>
          Judge my new version
        </Button>
        {!mine ? (
          <Button kind="secondary" disabled={busy !== null} onClick={() => void send("model")}>
            Let Draft Day rework it
          </Button>
        ) : null}
        <Button kind="ghost" disabled={busy !== null} onClick={() => void send("same")}>
          Judge again as it is
        </Button>
        <Button kind="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <p className="text-[11px] text-muted">&ldquo;Judge again as it is&rdquo; asks the scouts once more on the same words: any meter that moves is noise.</p>
    </form>
  );
}

const MOVE = { up: "up", down: "down", same: "same", "n/a": "not comparable" } as const;

function VersionColumn({ idea, views, k, watching }: { idea: IdeaCard; views: VersionView[]; k: number; watching: boolean }) {
  const v = views[k];
  const prev = previousJudged(views, k);
  const deltas = prev && v.scouting ? scoutDeltas(prev.scouting, v.scouting) : null;
  const flag = prev ? reworkFlag(prev, v) : null;
  const changed = k > 0 ? whatChanged(views[k - 1], v) : [];
  const m = mineClass(idea);
  return (
    <div className={`min-w-0 rounded-xl border p-3 md:flex-1 ${v.current ? "border-ink" : "border-hair"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-ink px-1.5 py-0.5 font-mono text-xs font-bold text-white">v{v.v}</span>
        {v.current ? <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">Current</span> : null}
        <span className="text-xs text-muted">{author(idea, v)}</span>
      </div>
      {k > 0 ? <p className="mt-1 text-xs text-muted">{changed.length ? `Changed: ${changed.join(", ")}` : "Same words, judged again"}{prev && prev.brief !== v.brief ? "; player card changed" : ""}</p> : null}
      <p className={`mt-2 font-bold leading-snug ${m}`}>{m ? v.title : <Checked text={v.title} />}</p>
      <p className={`mt-1 text-sm leading-snug ${m}`}>{m ? v.question : <Checked text={v.question} />}</p>
      <p className="mt-1 text-xs text-muted">
        Method: <span className={v.method ? m : ""}>{v.method || "not stated"}</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {v.ratings.topic ? <LabelChip label={v.ratings.topic} prefix="Topic" /> : null}
        {v.ratings.question ? <LabelChip label={v.ratings.question} prefix={v.ratings.topic ? "Question" : undefined} note={v.ratings.noMethod ? "no method" : undefined} /> : null}
      </div>
      {v.scouting ? (
        <ul className="mt-2 space-y-1.5" aria-label={`What the scouts said about version ${v.v}`}>
          {SCOUTS.map((def) => {
            const t = v.scouting!.takes.find((x) => x.scout === def.id);
            if (!t) return null;
            const d = deltas?.find((x) => x.scout === def.id);
            return (
              <li key={def.id} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                <span className="font-semibold">{def.name}</span>
                <span className="flex items-center gap-1.5">
                  <MeterBar meter={t.meter} name={def.meterName} />
                  {t.unstable ? <span className="text-[10px] font-bold text-amber-900">unstable</span> : null}
                  {d && d.change !== "same" ? <span className={`text-[10px] font-bold ${d.change === "up" ? "text-accent" : "text-muted"}`}>{MOVE[d.change]}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted">{v.current && watching ? "The scouts are looking at this version now." : v.current ? "Not judged yet." : "Changed before the scouts reported."}</p>
      )}
      {flag ? (
        <p role="note" className={`mt-2 rounded-lg px-2 py-1.5 text-xs leading-snug ${flag.kind === "noise" ? "bg-amber-100 font-semibold text-amber-950" : "border border-amber-300 text-amber-950"}`}>
          {flag.kind === "noise" ? "Noise flag. " : "Check. "}
          {flagText(flag)}
        </p>
      ) : null}
    </div>
  );
}

/** Every version of a reworked card side by side (stacked on a phone), oldest first. */
export function Versions({ ctx, idea }: { ctx: Ctx2; idea: IdeaCard }) {
  const views = versionsOf(ctx.run, idea, playerText(ctx.run.player));
  if (views.length < 2) return null;
  return (
    <section className="mt-4" aria-label={`Versions of ${idea.code}`}>
      <h4 className="text-sm font-bold">
        {idea.code}: {views.length} versions, side by side
      </h4>
      <div className="mt-2 flex flex-col gap-3 md:flex-row">
        {views.map((_, k) => (
          <VersionColumn key={k} idea={idea} views={views} k={k} watching={ctx.scouting.includes(idea.id)} />
        ))}
      </div>
    </section>
  );
}
