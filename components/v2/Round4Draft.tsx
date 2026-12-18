"use client";
// Round 4: the draft. Three picks, four blind scouts on each, flags, combos and a spread meter.
import { useState } from "react";
import { LABEL_MEANING } from "@/lib/v2/labels.ts";
import { SCOUTS } from "@/lib/v2/scouts.ts";
import type { IdeaCard, LitCheck, Scouting } from "@/lib/v2/types.ts";
import { versionOf } from "@/lib/v2/versions.ts";
import { Ball, Button, Checked, EchoChip, MeterBar, MethodLine, Ratings, RoundTitle } from "./bits";
import { ReworkPanel, Versions } from "./Rework";
import type { Ctx2 } from "./DraftNight";

const SPREAD = {
  narrow: { name: "Narrow", note: "Your picks sit close together: if one idea fails, the others may fail the same way." },
  some: { name: "Some spread", note: "Your picks differ, but share some ground." },
  wide: { name: "Wide", note: "Your picks are far apart: three different bets." },
} as const;

function workLink(w: LitCheck["works"][number]) {
  return w.url || (w.doi ? (w.doi.startsWith("http") ? w.doi : `https://doi.org/${w.doi}`) : w.openalexId);
}

/** Which of the six APIs answered, so "nothing found" is never confused with "nobody answered". */
function SourcesLine({ lit }: { lit: LitCheck }) {
  if (!lit.sources?.length) return null;
  return (
    <p className="text-[11px] text-muted">
      {lit.sources.map((x) => `${x.source}: ${x.status === "offline" ? "no answer" : x.n ? `${x.n} found` : "none"}`).join(" · ")}
    </p>
  );
}

function Literature({ lit }: { lit: LitCheck }) {
  if (lit.status === "offline")
    return <p className="text-xs text-amber-900">Not checked: most of the literature APIs did not answer. This does not mean nothing close exists.</p>;
  if (!lit.works.length)
    return (
      <div className="text-xs text-muted">
        <p>The literature search returned nothing for &ldquo;{lit.query}&rdquo;. Try a broader search before calling it new.</p>
        <SourcesLine lit={lit} />
      </div>
    );
  return (
    <ol className="mt-1 space-y-1 text-xs">
      {lit.works.map((w) => (
        <li key={w.openalexId} className="leading-snug">
          <a href={workLink(w)} target="_blank" rel="noreferrer" className="font-semibold text-accent underline-offset-2 hover:underline">
            {w.title}
          </a>{" "}
          <span className="text-muted">
            ({w.year ?? "n.d."}){w.venue ? `, ${w.venue}` : ""} · via {w.source ?? "OpenAlex"}
          </span>
        </li>
      ))}
      <li className="text-[11px] text-muted">Searched for &ldquo;{lit.query}&rdquo;.</li>
      <li>
        <SourcesLine lit={lit} />
      </li>
    </ol>
  );
}

function ScoutRows({ sc }: { sc: Scouting }) {
  return (
    <ul className="mt-3 divide-y divide-hair border-y border-hair" aria-label="What the scouts said (they saw the title, question and method, never who wrote it)">
      {SCOUTS.map((def) => {
        const t = sc.takes.find((x) => x.scout === def.id);
        if (!t) return null;
        return (
          <li key={def.id} className="py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="min-w-0 text-sm font-bold" title={def.ask}>
                {def.name}
              </span>
              <span className="flex items-center gap-2">
                <MeterBar meter={t.meter} name={def.meterName} />
                {t.unstable ? (
                  <span title="Asked twice, this scout gave two different answers. Treat the meter as uncertain." className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                    Unstable
                  </span>
                ) : null}
              </span>
            </div>
            <p className="mt-1 text-sm leading-snug">
              <Checked text={t.line} />
            </p>
            {t.unstable ? (
              <p className="mt-1 text-xs text-muted">
                Second try ({t.meter2}): <Checked text={t.line2} />
              </p>
            ) : null}
            {def.id === "reviewer2" ? (
              sc.lit.works.length ? (
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs font-semibold text-accent">The {sc.lit.works.length} closest works</summary>
                  <Literature lit={sc.lit} />
                </details>
              ) : (
                <Literature lit={sc.lit} />
              )
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Inline wait on a team card while its scouts work in the background: the rest of the draft stays usable. */
function Watching() {
  return (
    <div role="status" aria-live="polite" className="mt-3 rounded-xl bg-ink p-3 text-white">
      <div className="flex items-center gap-3">
        <div className="relative h-7 w-24 shrink-0 overflow-hidden" aria-hidden>
          <span className="absolute inset-x-0 bottom-0 h-px bg-white/50" />
          <span className="bounce-x absolute bottom-0 left-0" style={{ "--run": "72px" } as React.CSSProperties}>
            <span className="bounce-y block">
              <Ball size={16} />
            </span>
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-accent-light">Scouts watching the tape</p>
          <p className="text-xs text-white/75">Searching six literature databases; four scouts, two looks each. Keep drafting.</p>
        </div>
      </div>
    </div>
  );
}

function TeamCard({ ctx, idea, slot, team }: { ctx: Ctx2; idea: IdeaCard; slot: number; team: IdeaCard[] }) {
  const { run, act, busy, scoutAgain } = ctx;
  const watching = ctx.scouting.includes(idea.id);
  const [combining, setCombining] = useState(false);
  const [over, setOver] = useState(false);
  const [reworking, setReworking] = useState(false);
  const sc = run.scouting[idea.id];
  const n = versionOf(idea);
  const place = run.measure?.points[idea.id];
  const final = run.finalPick === idea.id;
  const echo = run.echoes?.[idea.id];
  const others = team.filter((t) => t.id !== idea.id);
  return (
    <article
      draggable
      onDragStart={(e) => e.dataTransfer.setData("text/plain", idea.id)}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const from = e.dataTransfer.getData("text/plain");
        if (from && from !== idea.id) void act("mergeCards", { a: from, b: idea.id });
      }}
      aria-label={`Pick ${slot}: ${idea.code}, ${idea.title}`}
      className={`slot-in flex flex-col rounded-2xl border-2 bg-white p-4 shadow-sm ${final ? "border-accent ring-4 ring-accent/20" : over ? "border-accent border-dashed" : "border-ink"}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Pick {slot}</span>
        <span className={`rounded-md px-1.5 py-0.5 font-mono text-xs font-bold ${idea.source === "human" ? "bg-ink text-white" : "bg-accent/10 text-accent"}`}>{idea.code}</span>
        {n > 1 ? <span className="rounded-md border border-ink/30 px-1.5 py-0.5 font-mono text-xs font-bold" title={`Reworked: version ${n}. Earlier versions are shown below the team.`}>v{n}</span> : null}
        {place ? <Ratings measure={run.measure} id={idea.id} /> : null}
        {echo ? <EchoChip code={echo} /> : null}
        {final ? <span className="ml-auto rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Final pick</span> : null}
      </div>
      <h3 className="mt-2 text-lg font-bold leading-snug">{idea.source === "human" ? idea.title : <Checked text={idea.title} />}</h3>
      <p className={`mt-1 text-[15px] leading-relaxed ${idea.source === "human" ? "mine" : ""}`}>{idea.source === "human" ? idea.question : <Checked text={idea.question} />}</p>
      <MethodLine idea={idea} className="mt-1" />
      {idea.mergedFrom ? <p className="mt-1 text-xs font-semibold text-muted">Combo of {idea.mergedFrom.join(" + ")}</p> : null}

      {watching ? (
        <Watching />
      ) : sc?.takes.length ? (
        <>
          <ScoutRows sc={sc} />
          {sc.lit.status === "offline" && !reworking ? (
            <Button kind="secondary" className="mt-2" disabled={busy !== null} onClick={() => act("retryLiterature", { ideaId: idea.id })}>
              Check the literature again
            </Button>
          ) : null}
          {sc.lit.status === "offline" && !reworking ? <p className="mt-1 text-[11px] text-muted">If the databases answer, all four scouts look again and their first verdict is kept as v{n}.</p> : null}
          {reworking ? (
            <ReworkPanel ctx={ctx} idea={idea} onClose={() => setReworking(false)} />
          ) : (
            <button type="button" disabled={busy !== null} onClick={() => setReworking(true)} className="mt-3 self-start text-sm font-semibold text-accent underline-offset-2 hover:underline disabled:opacity-40">
              Rework with the scouts&rsquo; notes
            </button>
          )}
        </>
      ) : (
        <div className="mt-3 rounded-xl bg-wash p-3 text-sm">
          <p>The scouts have not seen this card yet.</p>
          <Button kind="secondary" className="mt-2" onClick={() => scoutAgain(idea.id)}>
            Ask the scouts again
          </Button>
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        <button
          type="button"
          aria-pressed={final}
          disabled={!sc?.takes.length || watching || busy !== null}
          onClick={() => act("setFinalPick", { ideaId: idea.id })}
          className={`min-h-10 w-full rounded-lg border-2 px-3 text-sm font-bold disabled:opacity-40 ${final ? "border-accent bg-accent text-white" : "border-ink/20 hover:border-ink"}`}
        >
          {final ? "My final pick" : watching ? "Final pick after the scouts" : "Make this my final pick"}
        </button>
        {others.length ? (
          <button type="button" aria-expanded={combining} onClick={() => setCombining(!combining)} className="min-h-10 rounded-lg border-2 border-ink/20 px-3 text-sm font-bold hover:border-ink">
            Combine with…
          </button>
        ) : null}
        <button type="button" disabled={busy !== null} onClick={() => act("releaseCard", { ideaId: idea.id })} className="min-h-10 rounded-lg px-3 disabled:opacity-40 text-sm font-semibold text-muted hover:text-ink">
          Release
        </button>
      </div>
      {combining ? (
        <div className="mt-2 flex flex-wrap gap-2 rounded-xl bg-wash p-2">
          {others.map((o) => (
            <Button key={o.id} kind="secondary" disabled={busy !== null} busy={busy === "mergeCards"} onClick={() => act("mergeCards", { a: idea.id, b: o.id })}>
              {o.code}: {o.title.length > 28 ? `${o.title.slice(0, 28)}…` : o.title}
            </Button>
          ))}
          <p className="w-full text-xs text-muted">Makes one new card from the two. Both originals stay on the pitch.</p>
        </div>
      ) : null}
    </article>
  );
}

export function Round4Draft({ ctx }: { ctx: Ctx2 }) {
  const { run, act, busy, go, scouting } = ctx;
  const [pending, setPending] = useState<string | null>(null);
  const m = run.measure;
  if (!m || !run.pitchConfirmedAt) {
    return (
      <section>
        <RoundTitle round={4} title="The draft" lede="Put some idea cards on the pitch first, then draft three of them." />
        <Button onClick={() => go(3)}>Back to the pitch</Button>
      </section>
    );
  }
  const team = run.drafted.map((id) => run.ideas.find((i) => i.id === id)).filter((i): i is IdeaCard => Boolean(i));
  const full = team.length >= 3;
  const pool = run.ideas
    .filter((i) => i.source !== "ai-plain" && m.points[i.id] && !run.drafted.includes(i.id))
    .sort((a, b) => m.points[b.id].z - m.points[a.id].z);
  const sp = run.spread;
  const byId = (id: string) => run.ideas.find((i) => i.id === id);
  const final = run.finalPick ? byId(run.finalPick) : undefined;
  // reworked cards, my team first; a released or combined card keeps its history on screen
  const reworked = [...team, ...run.ideas.filter((i) => !team.includes(i))].filter((i) => i.versions?.length);

  return (
    <section>
      <RoundTitle
        round={4}
        title="The draft"
        lede="Draft three cards into your team: each pick lands at once, and four scouts react in the background, seeing its title, research question and method, never who wrote it. Drag one pick onto another, or use Combine, to merge them."
      />

      {sp ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-hair p-3">
          <span className="text-sm font-bold">Team spread</span>
          <span className="flex gap-1" aria-label={`Team spread: ${SPREAD[sp.level].name}`}>
            {(["narrow", "some", "wide"] as const).map((l, k) => (
              <span key={l} className={`h-2.5 w-10 rounded-sm ${k <= ["narrow", "some", "wide"].indexOf(sp.level) ? "bg-accent" : "bg-hair"}`} />
            ))}
          </span>
          <span className="text-sm font-semibold">{SPREAD[sp.level].name}</span>
          <span className="min-w-0 basis-full text-sm text-muted sm:basis-auto sm:flex-1">{SPREAD[sp.level].note}</span>
          {sp.suggestion && byId(sp.suggestion.out) && byId(sp.suggestion.in) ? (
            <span className="flex w-full flex-wrap items-center gap-2 text-sm">
              Try swapping {byId(sp.suggestion.out)!.code} for {byId(sp.suggestion.in)!.code}, the card on the pitch furthest from your other two.
              <Button kind="secondary" disabled={busy !== null} busy={busy === "swapDraft"} onClick={() => act("swapDraft", { out: sp.suggestion!.out, into: sp.suggestion!.in })}>
                Swap them
              </Button>
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((k) =>
          team[k] ? (
            <TeamCard key={team[k].id} ctx={ctx} idea={team[k]} slot={k + 1} team={team} />
          ) : (
            <div key={`empty-${k}`} className="flex min-h-40 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-ink/25 p-4 text-center">
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Pick {k + 1}</span>
              <span className="mt-1 text-sm text-muted">Draft a card from the list below.</span>
            </div>
          ),
        )}
      </div>

      {reworked.length ? (
        <div className="mt-6 rounded-2xl border border-hair p-4">
          <h3 className="text-lg font-bold">Reworks</h3>
          <p className="mt-1 text-sm text-muted">
            Every version stays, with what the scouts said about it. A meter that rises while the scouts saw exactly the same thing is flagged as noise; one that rises while your player card stayed the same gets a check.
          </p>
          {reworked.map((t) => (
            <Versions key={t.id} ctx={ctx} idea={t} />
          ))}
        </div>
      ) : null}

      <div className="mt-10">
        <h3 className="text-xl font-bold">On the pitch ({pool.length}), furthest out first</h3>
        <ul className="mt-3 divide-y divide-hair border-y border-hair">
          {pool.map((i) => (
            <li key={i.id} className="flex flex-wrap items-start gap-3 py-3 sm:flex-nowrap">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-md px-1.5 py-0.5 font-mono text-xs font-bold ${i.source === "human" ? "bg-ink text-white" : "bg-accent/10 text-accent"}`}>{i.code}</span>
                  {i.versions?.length ? <span className="rounded-md border border-ink/30 px-1.5 py-0.5 font-mono text-xs font-bold" title="Reworked: earlier versions are in the Reworks panel">v{versionOf(i)}</span> : null}
                  <Ratings measure={m} id={i.id} />
                  {run.echoes?.[i.id] ? <EchoChip code={run.echoes[i.id]} /> : null}
                  <span className="font-bold">{i.title}</span>
                </div>
                <p className={`mt-1 line-clamp-2 text-sm leading-snug text-muted ${i.source === "human" ? "mine" : ""}`} title={i.question}>
                  {i.question}
                </p>
                <p className={`mt-0.5 line-clamp-1 text-xs text-muted ${i.source === "human" && i.method?.trim() ? "mine" : ""}`} title={i.method || undefined}>
                  Method: {i.method?.trim() || "not stated"}
                </p>
              </div>
              <Button
                kind="secondary"
                disabled={full || busy !== null}
                busy={busy === "draftCard" && pending === i.id}
                onClick={async () => {
                  setPending(i.id);
                  await act("draftCard", { ideaId: i.id });
                  setPending(null);
                }}
              >
                Draft
              </Button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">
          {m.topic ? "Topic rates the title alone; Question rates the research question and method. " : ""}Labels: {Object.entries(LABEL_MEANING).map(([l, t]) => `${l}, ${t.toLowerCase()}`).join("; ")}.
        </p>
      </div>

      <div className="no-print sticky bottom-3 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-hair bg-white/95 p-3 shadow-lg backdrop-blur">
        <Button
          disabled={!final || scouting.includes(final.id) || (busy !== null && busy !== "buildSheet")}
          busy={busy === "buildSheet"}
          onClick={async () => {
            if (await act("buildSheet")) go(5);
          }}
        >
          Build my reference sheet
        </Button>
        <span className="min-w-0 basis-full text-xs text-muted sm:basis-0 sm:flex-1 sm:text-sm">
          {final ? `For ${final.code}: ${final.title}` : scouting.length ? `Scouts watching ${scouting.length === 1 ? "one card" : `${scouting.length} cards`}. Pick your final card once they report.` : team.length ? "Choose your final pick from your team." : "Draft up to three cards, then choose your final pick."}
        </span>
      </div>
    </section>
  );
}
