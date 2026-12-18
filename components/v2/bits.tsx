"use client";
// Small shared pieces for the v2 screens.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { flagUnverified } from "@/lib/citations.ts";
import { LABEL_MEANING } from "@/lib/v2/labels.ts";
import type { CardType, DeckCard, IdeaCard, Label, Measure, Meter, Placement } from "@/lib/v2/types.ts";

export { Button } from "../ui";

export const CARD_NAME: Record<CardType, string> = { question: "Question", setting: "Setting", method: "Method", wildcard: "Wildcard" };
export const CARD_HINT: Record<CardType, string> = {
  question: "what you want to know",
  setting: "sport, league, level, place",
  method: "how you'd find out",
  wildcard: "a distant field to borrow from",
};

/** Label chip: grey for Crowded, deeper blue the further out. */
const LABEL_STYLE: Record<Label, string> = {
  Crowded: "bg-wash text-muted border-hair",
  Familiar: "bg-white text-ink border-ink/20",
  Fresh: "bg-accent/10 text-accent border-accent/30",
  Rare: "bg-accent/20 text-accent border-accent/50",
  Uncharted: "bg-accent text-white border-accent",
};

export function LabelChip({ label, low, prefix, note }: { label: Label; low?: boolean; prefix?: string; note?: string }) {
  return (
    <span title={`${prefix ? `${prefix} rating: ` : ""}${LABEL_MEANING[label]}`} className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${LABEL_STYLE[label]}`}>
      {prefix ? <span className="font-medium opacity-80">{prefix}</span> : null}
      {label}
      {low ? <span className="font-medium opacity-80">· rough guess</span> : null}
      {note ? <span className="font-medium opacity-80">· {note}</span> : null}
    </span>
  );
}

/**
 * The two ratings side by side: the topic (title alone) and the question (question + method). A night measured before
 * 18 Dec has only one rating, on title + question, and shows it unlabelled.
 */
export function Ratings({ measure, id }: { measure?: Measure; id: string }) {
  const q = measure?.points[id];
  if (!q) return null;
  const t = measure?.topic?.points[id];
  if (!t || measure?.basis !== "question+method") return <LabelChip label={q.label} low={q.low} />;
  return (
    <>
      <LabelChip prefix="Topic" label={t.label} />
      <LabelChip prefix="Question" label={q.label} low={q.low} note={q.noMethod ? "no method" : undefined} />
    </>
  );
}

export function RoundTitle({ round, title, lede, children }: { round: number; title: string; lede: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="max-w-2xl">
        <div className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Round {round} of 5</div>
        <h2 className="mt-1 text-3xl font-extrabold sm:text-4xl">{title}</h2>
        <p className="mt-2 text-[17px] leading-relaxed text-muted">{lede}</p>
      </div>
      {children}
    </header>
  );
}

/** A ball in line art (a handball: two seams). Part of the motion, not decoration. */
export function Ball({ size = 36, className = "", style }: { size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" className={className} style={style} aria-hidden>
      <circle cx="14" cy="14" r="12.5" fill="#ffffff" stroke="#0e1116" strokeWidth="2" />
      <path d="M3.5 9.5 C 10 12, 18 12, 24.5 9.5 M3.5 18.5 C 10 16, 18 16, 24.5 18.5 M14 1.5 C 10.5 8, 10.5 20, 14 26.5" fill="none" stroke="#2557d6" strokeWidth="1.6" />
    </svg>
  );
}

/**
 * A deck card face. With `throwFrom`, the card is thrown in: a ball arcs from the dealer and the card is
 * caught where it lands (`dx` = length of the throw in px, `delay` in ms).
 */
export function CardFace({ card, locked, delay = 0, throwFrom, children }: { card: DeckCard; locked?: boolean; delay?: number; throwFrom?: { dx: number; delay: number } | null; children?: ReactNode }) {
  const wild = card.type === "wildcard";
  const style = (throwFrom ? { "--d": `${throwFrom.delay}ms`, "--dx": `${throwFrom.dx}px` } : { animationDelay: `${delay}ms` }) as CSSProperties;
  return (
    <div
      style={style}
      className={`${throwFrom ? "caught" : throwFrom === null ? "" : "deal"} relative flex min-h-[11.5rem] flex-col rounded-2xl border-2 p-4 shadow-sm ${wild ? "border-accent bg-accent text-white" : "border-ink bg-white"} ${locked ? "ring-4 ring-accent/30" : ""}`}
    >
      <div className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.16em] ${wild ? "text-white/80" : "text-muted"}`}>
        <span>{CARD_NAME[card.type]}</span>
        <Reach n={card.reach} light={wild} />
      </div>
      <div className="mt-3 font-display text-2xl font-extrabold leading-tight">{card.title}</div>
      <p className={`mt-1 text-sm leading-snug ${wild ? "text-white/90" : "text-muted"}`}>{card.text}</p>
      <div className="mt-auto pt-3">{children}</div>
      {locked ? <span className={`absolute right-3 top-9 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${wild ? "bg-white text-accent" : "bg-ink text-white"}`}>Locked</span> : null}
    </div>
  );
}

/** The thrown ball for a card slot (rendered beside the card, in a relative wrapper). */
export function ThrowBall({ dx, delay }: { dx: number; delay: number }) {
  return <Ball className="throw-ball" style={{ "--d": `${delay}ms`, "--dx": `${dx}px` } as CSSProperties} />;
}

/** How far a card reaches from home: four pips. */
export function Reach({ n, light }: { n: number; light?: boolean }) {
  return (
    <span className="flex items-center gap-0.5" title={`Reach ${n} of 3: how far from the usual papers this card pushes`} aria-label={`reach ${n} of 3`}>
      {[0, 1, 2, 3].map((k) => (
        <span key={k} className={`size-1.5 rounded-full ${k <= n ? (light ? "bg-white" : "bg-accent") : light ? "bg-white/30" : "bg-hair"}`} />
      ))}
    </span>
  );
}

/** "Echoes your idea": the card sits closer to one of my ideas than anything a plain prompt gives. */
export function EchoChip({ code }: { code: string }) {
  return (
    <span title={`This card sits closer to your idea ${code} than anything a plain prompt gives everyone. It may be your idea handed back.`} className="inline-flex shrink-0 items-center rounded-full border border-dashed border-ink px-2 py-0.5 text-xs font-bold">
      Echoes your {code}
    </span>
  );
}

/** An idea card: label, title, the research question, why it's new, and the cards it came from. */
export function IdeaView({ idea, measure, selected, echo, children, delay = 0 }: { idea: IdeaCard; measure?: Measure; selected?: boolean; echo?: string; children?: ReactNode; delay?: number }) {
  const place: Placement | undefined = measure?.points[idea.id];
  const mine = idea.source === "human";
  return (
    <article
      id={`idea-${idea.id}`}
      style={{ animationDelay: `${delay}ms` }}
      className={`flip flex scroll-mt-28 flex-col rounded-2xl border bg-white p-4 shadow-sm transition ${selected ? "border-accent ring-4 ring-accent/20" : "border-hair"}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-md px-1.5 py-0.5 font-mono text-xs font-bold ${mine ? "bg-ink text-white" : "bg-accent/10 text-accent"}`}>{idea.code}</span>
        {place ? <Ratings measure={measure} id={idea.id} /> : <span className="rounded-full border border-dashed border-ink/30 px-2.5 py-0.5 text-xs font-semibold text-muted">not on the pitch yet</span>}
        {echo ? <EchoChip code={echo} /> : null}
        <span className="ml-auto text-xs text-muted">{mine ? "my idea" : "Draft Day"}</span>
      </div>
      <h3 className="mt-3 text-lg font-bold leading-snug">{mine ? idea.title : <Checked text={idea.title} />}</h3>
      <p className={`mt-2 text-[15px] leading-relaxed ${mine ? "mine" : ""}`}>{mine ? idea.question : <Checked text={idea.question} />}</p>
      <MethodLine idea={idea} />
      {idea.whyNew ? (
        <p className="mt-3 border-l-2 border-accent pl-3 text-sm leading-snug">
          <span className="font-semibold">Why it's new: </span>
          <span className={mine ? "mine" : "text-muted"}>{idea.whyNew}</span>
        </p>
      ) : null}
      {idea.mergedFrom ? (
        <p className="mt-3 text-xs font-semibold text-muted">Combo of {idea.mergedFrom.join(" + ")}</p>
      ) : idea.builtFromTitles.length ? (
        <div className="mt-3 flex flex-wrap gap-1" aria-label="Built from these cards">
          {idea.builtFromTitles.map((t, k) => (
            <span key={k} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${k === 3 ? "bg-accent text-white" : "bg-wash text-ink"}`}>
              {t}
            </span>
          ))}
        </div>
      ) : null}
      {children}
    </article>
  );
}

/** How the idea would be answered. Mine is in my words; an empty method says so rather than being filled in. */
export function MethodLine({ idea, className = "mt-2" }: { idea: IdeaCard; className?: string }) {
  const mine = idea.source === "human";
  const m = idea.method?.trim();
  return (
    <p className={`${className} text-sm leading-snug`}>
      <span className="font-semibold">Method: </span>
      {m ? <span className={mine ? "mine" : "text-muted"}>{mine ? m : <Checked text={m} />}</span> : <span className="text-muted">not stated</span>}
    </p>
  );
}

/** Low / medium / high in three segments. null = could not judge. */
export function MeterBar({ meter, name }: { meter: Meter | null; name: string }) {
  const n = meter === "low" ? 1 : meter === "medium" ? 2 : meter === "high" ? 3 : 0;
  return (
    <span className="inline-flex items-center gap-2" aria-label={`${name}: ${meter ?? "not checked"}`}>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((k) => (
          <span key={k} className={`h-2 w-5 overflow-hidden rounded-sm ${meter ? "bg-hair" : "border border-dashed border-ink/30"}`}>
            {k <= n ? <span className="fill block h-full w-full bg-accent" style={{ animationDelay: `${k * 120}ms` }} /> : null}
          </span>
        ))}
      </span>
      <span className="min-w-14 whitespace-nowrap text-xs font-bold">{meter ?? "not checked"}</span>
    </span>
  );
}

/** Model-written text, with any author-year or DOI pattern split out and marked unverified. */
export function Checked({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={className}>
      {flagUnverified(text).map((seg, k) =>
        seg.unverified ? (
          <span key={k} className="underline decoration-dotted" title="Not returned by the literature search in this session">
            {seg.text} <span className="rounded bg-amber-100 px-1 text-[10px] font-bold uppercase text-amber-900">unverified</span>
          </span>
        ) : (
          <span key={k}>{seg.text}</span>
        ),
      )}
    </span>
  );
}

const WAITS: Record<string, string[]> = {
  makeIdeas: ["Shuffling your card combinations", "Asking a plain prompt what everyone else gets", "Calibrating the centre circle", "Measuring how far each card lands"],
  goStranger: ["Reaching for a stranger wildcard", "Writing the new cards", "Measuring how far each card lands"],
  backToSensible: ["Pulling back to your sport and methods", "Writing the new cards", "Measuring how far each card lands"],
  branchSeed: ["Reading what bugs you", "Branching it into other courts, players and fields", "Drawing the map"],
  dealDeck: ["Shuffling the four piles", "Fitting each card to your player card", "Dealing your hand"],
  mergeCards: ["Combining the two cards", "Placing the combo on the pitch"],
  reworkCard: ["Reading the scouts' notes", "Keeping the earlier version beside the new one", "Placing the new version on the pitch"],
  buildSheet: ["Checking the closest real works", "Writing your reference sheet", "Planning the first weeks"],
  sampleNight: ["Playing a whole night on sample data", "Drafting three cards", "Writing the reference sheet"],
};
export const LONG_ACTIONS = Object.keys(WAITS);

/** The wait, as a warm-up: a ball bounces along the touchline while a gauge calibrates. Steps show roughly what is happening. */
export function Calibrating({ action }: { action: string }) {
  const steps = WAITS[action] ?? ["Working"];
  const [k, setK] = useState(0);
  useEffect(() => {
    setK(0);
    const t = setInterval(() => setK((x) => Math.min(x + 1, steps.length - 1)), 2600);
    return () => clearInterval(t);
  }, [action, steps.length]);
  return (
    <div role="status" aria-live="polite" className="no-print fixed inset-x-0 bottom-24 z-30 mx-auto flex w-[min(28rem,calc(100%-2rem))] items-center gap-4 rounded-2xl bg-ink p-3 pr-4 text-white shadow-2xl">
      <svg viewBox="0 0 240 64" className="h-12 w-44 shrink-0" aria-hidden>
        {/* gauge */}
        <path d="M22 52 A38 38 0 0 1 98 52" fill="none" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="6" strokeLinecap="round" />
        {[-70, -35, 0, 35, 70].map((a) => (
          <line key={a} x1="60" y1="18" x2="60" y2="23" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="2" transform={`rotate(${a} 60 52)`} />
        ))}
        <g className="needle">
          <line x1="60" y1="52" x2="60" y2="22" stroke="#6ea0ff" strokeWidth="3" strokeLinecap="round" />
        </g>
        <circle cx="60" cy="52" r="4" fill="#ffffff" />
        {/* touchline and a bouncing ball */}
        <line x1="120" y1="60" x2="234" y2="60" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2" />
        <g className="bounce-x" style={{ "--run": "96px" } as CSSProperties}>
          <g className="bounce-y">
            <circle cx="128" cy="51" r="7" fill="#ffffff" />
            <path d="M121.5 49 C 126 50.5, 130 50.5, 134.5 49 M128 44 C 126 48, 126 54, 128 58" fill="none" stroke="#2557d6" strokeWidth="1.3" />
          </g>
        </g>
      </svg>
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-accent-light">Calibrating</div>
        <div className="text-sm font-semibold leading-snug">{steps[k]}…</div>
      </div>
    </div>
  );
}

/** Four face-down piles riffle-shuffling while the deck is dealt. */
export function ShufflingDeck({ label = "Shuffling the deck" }: { label?: string }) {
  const piles = ["Question", "Setting", "Method", "Wildcard"];
  return (
    <div className="relative isolate overflow-hidden rounded-2xl border border-hair bg-wash p-4 sm:p-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {piles.map((name, k) => (
          <div key={name} className="relative mr-2 mb-2 h-28 sm:h-44">
            {[2, 1, 0].map((d) => (
              <span
                key={d}
                aria-hidden
                className={`riffle absolute inset-0 rounded-2xl border-2 ${k === 3 ? "border-accent bg-accent" : "border-ink bg-ink"}`}
                style={{ animationDelay: `${k * 120 + d * 90}ms`, "--rx": `${(d - 1) * 14 - 6}px`, "--rr": `${(d - 1) * 5 - 3}deg`, top: `${d * 4}px`, left: `${d * 4}px` } as CSSProperties}
              >
                {d === 0 ? (
                  <span className="flex h-full flex-col items-center justify-center gap-2 text-white">
                    <Ball />
                    <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">{name}</span>
                  </span>
                ) : null}
              </span>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm font-semibold">{label}…</p>
      <p className="text-xs text-muted">Each pile is written for your player card. This takes up to a minute with live models.</p>
    </div>
  );
}

/** Face-down idea cards waiting to be turned over while a deal is written. */
export function FaceDownCards({ n, label }: { n: number; label: string }) {
  return (
    <div>
      <p className="text-sm font-semibold">{label}…</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        {Array.from({ length: n }, (_, k) => (
          <div key={k} aria-hidden className="waiting flex h-24 sm:h-40 items-center justify-center rounded-2xl border-2 border-ink bg-ink text-white" style={{ animationDelay: `${k * 160}ms` }}>
            <span className="flex flex-col items-center gap-2">
              <Ball />
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/60">Idea card {k + 1}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
