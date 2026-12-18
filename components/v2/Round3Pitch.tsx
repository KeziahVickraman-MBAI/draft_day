"use client";
import { useState } from "react";
import { LABEL_MEANING } from "@/lib/v2/labels.ts";
import { LABELS, type IdeaCard, type Label } from "@/lib/v2/types.ts";
import { needsQuestion } from "@/lib/novelty.ts";
import { Button, IdeaView, LabelChip, RoundTitle, FaceDownCards } from "./bits";
import type { Ctx2 } from "./DraftNight";
import { Pitch } from "./Pitch";

const input = "w-full rounded-lg border border-ink/20 bg-white px-3 py-2 text-[15px] focus:border-accent focus:outline-none";

/**
 * My own words for one of my ideas: the research question, how I would answer it, and why it's new. The form starts with
 * what I wrote before (or empty). Nothing is suggested or filled in for me.
 */
function MyWordsForm({ ctx, idea, onClose }: { ctx: Ctx2; idea: IdeaCard; onClose?: () => void }) {
  const waiting = needsQuestion(idea);
  const [q, setQ] = useState(waiting ? "" : idea.question);
  const [method, setMethod] = useState(idea.method ?? "");
  const [why, setWhy] = useState(idea.whyNew);
  const scouted = Boolean(ctx.run.scouting[idea.id]);
  return (
    <form
      className="my-2 space-y-2 rounded-xl bg-wash p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await ctx.act("setMyQuestion", { ideaId: idea.id, question: q, method, whyNew: why })) onClose?.();
      }}
    >
      <p className="text-sm font-bold">
        <span className="mr-2 rounded-md bg-ink px-1.5 py-0.5 font-mono text-xs text-white">{idea.code}</span>
        <span className="mine font-normal">{idea.title}</span>
      </p>
      <label htmlFor={`q-${idea.id}`} className="block text-sm font-semibold">
        Research question <span className="font-normal text-muted">(one sentence: who or where, the outcome, what you compare)</span>
      </label>
      <textarea id={`q-${idea.id}`} rows={2} className={`${input} mine`} value={q} onChange={(e) => setQ(e.target.value)} />
      <label htmlFor={`m-${idea.id}`} className="block text-sm font-semibold">
        Method <span className="font-normal text-muted">(one line: the design and the data; optional, but the question rating and the scouts use it)</span>
      </label>
      <textarea id={`m-${idea.id}`} rows={2} className={`${input} mine`} value={method} onChange={(e) => setMethod(e.target.value)} />
      <label htmlFor={`w-${idea.id}`} className="block text-sm font-semibold">
        Why it&rsquo;s new <span className="font-normal text-muted">(optional)</span>
      </label>
      <input id={`w-${idea.id}`} className={`${input} mine`} value={why} onChange={(e) => setWhy(e.target.value)} />
      {scouted ? <p className="text-xs text-amber-900">The scouts have seen this card. Changing the question or method starts a new version: their verdict on this one is kept beside it, and they judge the new one.</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" kind="secondary" disabled={q.trim().split(/\s+/).length < 6} busy={ctx.busy === "setMyQuestion"}>
          {waiting ? "Put it on the pitch" : "Save and rate again"}
        </Button>
        {onClose ? (
          <Button type="button" kind="ghost" onClick={onClose}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** A title-only idea of mine, waiting for its question. */
function MyQuestion({ ctx, idea }: { ctx: Ctx2; idea: IdeaCard }) {
  const [open, setOpen] = useState(false);
  if (open) return <MyWordsForm ctx={ctx} idea={idea} onClose={() => setOpen(false)} />;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hair py-2.5">
      <span className="min-w-0">
        <span className="mr-2 rounded-md bg-ink px-1.5 py-0.5 font-mono text-xs font-bold text-white">{idea.code}</span>
        <span className="mine">{idea.title}</span>
      </span>
      <Button kind="ghost" onClick={() => setOpen(true)}>
        Write the question
      </Button>
    </div>
  );
}

/** On a card of mine that is already on the pitch: rewrite its question and method in my words. */
function EditMine({ ctx, idea }: { ctx: Ctx2; idea: IdeaCard }) {
  const [open, setOpen] = useState(false);
  if (open) return <MyWordsForm ctx={ctx} idea={idea} onClose={() => setOpen(false)} />;
  return (
    <button type="button" onClick={() => setOpen(true)} className="mt-3 self-start text-sm font-semibold text-accent underline-offset-2 hover:underline">
      {idea.method?.trim() ? "Edit my question and method" : "Add my method, or sharpen the question"}
    </button>
  );
}

export function Round3Pitch({ ctx }: { ctx: Ctx2 }) {
  const { run, act, busy, go } = ctx;
  const [sel, setSel] = useState<string | undefined>();
  const [filter, setFilter] = useState<Label | "all">("all");
  const m = run.measure;
  const cards = run.ideas.filter((i) => i.source !== "ai-plain");
  const onPitch = cards.filter((i) => m?.points[i.id]);
  const waiting = cards.filter((i) => i.source === "human" && needsQuestion(i));
  const hasMine = cards.some((i) => i.source === "human");
  const counts = Object.fromEntries(LABELS.map((l) => [l, onPitch.filter((i) => m!.points[i.id].label === l).length])) as Record<Label, number>;
  const shown = onPitch
    .filter((i) => filter === "all" || m!.points[i.id].label === filter)
    .sort((a, b) => m!.points[b.id].z - m!.points[a.id].z);
  const strangerLeft = 3 - run.strangerUsed;
  const pick = (id: string) => {
    setSel(id);
    setFilter("all");
    setTimeout(() => document.getElementById(`idea-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };

  if (!m) {
    return (
      <section>
        <RoundTitle round={3} title="The pitch" lede="Deal some idea cards first, then see where they land." />
        <Button onClick={() => go(2)}>Back to the deck</Button>
      </section>
    );
  }

  return (
    <section>
      <RoundTitle round={3} title="The pitch" lede="The middle is what a plain AI prompt gives everyone. The further out a card lands, the fewer people have thought of it. The ring rates the research question and method; the topic gets its own rating beside it." />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Pitch ideas={run.ideas} measure={m} selectedId={sel} onSelect={pick} />
        <aside className="space-y-4">
          <ol className="space-y-1.5" aria-label="What the labels mean">
            {[...LABELS].reverse().map((l) => (
              <li key={l}>
                <button
                  type="button"
                  aria-pressed={filter === l}
                  onClick={() => setFilter(filter === l ? "all" : l)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${filter === l ? "bg-wash ring-1 ring-ink/20" : "hover:bg-wash"}`}
                >
                  <LabelChip label={l} />
                  <span className="min-w-0 flex-1 text-xs text-muted">{LABEL_MEANING[l]}</span>
                  <span className="font-display text-lg font-bold tabular-nums">{counts[l]}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="space-y-2 rounded-2xl border border-hair p-3">
            <Button kind="secondary" className="w-full" disabled={strangerLeft <= 0} busy={busy === "goStranger"} onClick={() => act("goStranger")}>
              Go stranger {strangerLeft > 0 ? `(${strangerLeft} left)` : "(used up)"}
            </Button>
            <Button kind="secondary" className="w-full" busy={busy === "backToSensible"} onClick={() => act("backToSensible")}>
              Back to sensible
            </Button>
            <p className="text-xs text-muted">Each deals new cards next to these. Stranger borrows from further away; sensible keeps to your sport, your methods, no wildcard.</p>
          </div>
          {!hasMine ? (
            <Button kind="secondary" className="w-full" busy={busy === "loadEssayIdeas"} onClick={() => act("loadEssayIdeas")}>
              Add my essay ideas (H1–H7)
            </Button>
          ) : null}
        </aside>
      </div>

      {busy === "goStranger" || busy === "backToSensible" ? (
        <div className="mt-8">
          <FaceDownCards n={run.locked.length === 4 ? 1 : 6} label={busy === "goStranger" ? "Dealing stranger cards" : "Dealing sensible cards"} />
        </div>
      ) : null}

      <div className="mt-8 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xl font-bold">{filter === "all" ? `All ${onPitch.length} cards, furthest out first` : `${filter}: ${shown.length}`}</h3>
        {filter !== "all" ? (
          <button type="button" className="text-sm font-semibold text-accent" onClick={() => setFilter("all")}>
            Show all
          </button>
        ) : null}
      </div>
      <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((i, k) => (
          <IdeaView key={i.id} idea={i} measure={m} selected={i.id === sel} echo={run.echoes?.[i.id]} delay={Math.min(k, 8) * 50}>
            {i.source === "human" ? <EditMine ctx={ctx} idea={i} /> : null}
          </IdeaView>
        ))}
      </div>

      {waiting.length ? (
        <div className="mt-10">
          <h3 className="text-xl font-bold">My ideas waiting for a question ({waiting.length})</h3>
          <p className="mt-1 text-sm text-muted">These are titles only. Write each as one research question, in your words, to place it on the pitch.</p>
          <div className="mt-3 max-w-3xl border-b border-hair">
            {waiting.map((i) => (
              <MyQuestion key={i.id} ctx={ctx} idea={i} />
            ))}
          </div>
        </div>
      ) : null}

      <details className="mt-10 rounded-2xl border border-hair p-4 text-sm">
        <summary className="cursor-pointer font-bold">How this is measured</summary>
        <div className="mt-3 space-y-2 leading-relaxed text-muted">
          <p>
            A plain prompt (&ldquo;Give me 10 sports-analytics research paper ideas.&rdquo;) runs {m.n / 10 >= 1 ? Math.round(m.n / 10) : 1} times with no player card and no memory. Those {m.n} ideas are{" "}
            <em>Everyone&rsquo;s pick</em>.
          </p>
          {m.basis === "question+method" && m.topic ? (
            <>
              <p>
                Each card gets two ratings, each compared like for like with Everyone&rsquo;s pick, and turned into numbers the same way (
                {m.method === "embeddings" ? `meaning-based embeddings, ${m.model}` : "word matching (TF-IDF), because the embedding service is off"}). A card&rsquo;s distance from the middle of Everyone&rsquo;s pick is compared with how spread out
                Everyone&rsquo;s pick is.
              </p>
              <p>
                <strong className="text-ink">Question rating</strong> (the ring on the pitch), never with a method on one side only.{" "}
                {m.plainWithMethod && m.plainWithMethod === m.n ? (
                  <>
                    A card with a method: its question plus method, without the title, against the questions plus methods of Everyone&rsquo;s pick. z = (distance − {m.mu0.toFixed(3)}) / {m.sigma0.toFixed(3)}. Crowded up to z {m.cuts[0].toFixed(1)}; Familiar up to{" "}
                    {m.cuts[1].toFixed(1)}; Fresh up to {m.cuts[2].toFixed(1)}; Rare up to {m.cuts[3].toFixed(1)}; Uncharted beyond.
                  </>
                ) : (
                  <>Everyone&rsquo;s pick on this night has no methods (it was made before 18 Dec), so every card is rated on its question alone. </>
                )}
              </p>
              {m.questionOnly ? (
                <p>
                  A card without a method{m.plainWithMethod && m.plainWithMethod === m.n ? "" : " (here, every card)"}: its question alone, against the questions alone of Everyone&rsquo;s pick. z = (distance − {m.questionOnly.mu0.toFixed(3)}) /{" "}
                  {m.questionOnly.sigma0.toFixed(3)}. Crowded up to z {m.questionOnly.cuts[0].toFixed(1)}; Familiar up to {m.questionOnly.cuts[1].toFixed(1)}; Fresh up to {m.questionOnly.cuts[2].toFixed(1)}; Rare up to{" "}
                  {m.questionOnly.cuts[3].toFixed(1)}; Uncharted beyond. These cards carry &ldquo;no method&rdquo;.
                </p>
              ) : null}
              <p>
                <strong className="text-ink">Topic rating</strong>: the title alone, against the titles of Everyone&rsquo;s pick. z = (distance − {m.topic.mu0.toFixed(3)}) / {m.topic.sigma0.toFixed(3)}. Crowded up to z{" "}
                {m.topic.cuts[0].toFixed(1)}; Familiar up to {m.topic.cuts[1].toFixed(1)}; Fresh up to {m.topic.cuts[2].toFixed(1)}; Rare up to {m.topic.cuts[3].toFixed(1)}; Uncharted beyond.
              </p>
              <p>
                A familiar topic can carry a fresh question, and the other way round, so the two are never averaged. &ldquo;Rough guess&rdquo; marks a card of mine whose rated text comes to fewer than 12 words.
              </p>
            </>
          ) : (
            <>
              <p>
                Each card&rsquo;s title and research question are turned into numbers ({m.method === "embeddings" ? `meaning-based embeddings, ${m.model}` : "word matching (TF-IDF), because the embedding service is off"}). Its distance from the
                middle of Everyone&rsquo;s pick is compared with how spread out Everyone&rsquo;s pick is: z = (distance − {m.mu0.toFixed(3)}) / {m.sigma0.toFixed(3)}.
              </p>
              <p>
                Labels: Crowded up to z {m.cuts[0].toFixed(1)}; Familiar up to {m.cuts[1].toFixed(1)} (the strangest plain-prompt idea); Fresh up to {m.cuts[2].toFixed(1)}; Rare up to {m.cuts[3].toFixed(1)}; Uncharted beyond.
                &ldquo;Rough guess&rdquo; marks a card of mine with fewer than 12 words. Deal or rate a card again to see the separate topic and question ratings.
              </p>
            </>
          )}
          {m.method === "tfidf" ? (
            <p className="text-amber-900">
              Word matching only sees shared words, so any card that shares no words with Everyone&rsquo;s pick lands at the same distance, and most land Uncharted. Titles are a few words long, so topic ratings are the coarsest of all. Labels
              are coarse until the embedding service runs.
            </p>
          ) : null}
          <p>No model scores its own ideas: the label is a distance, not an opinion.</p>
        </div>
      </details>

      <div className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-hair bg-white/95 p-3 shadow-lg backdrop-blur">
        <Button
          disabled={onPitch.length < 3}
          busy={busy === "confirmPitch"}
          onClick={async () => {
            if (run.pitchConfirmedAt || (await act("confirmPitch"))) go(4);
          }}
        >
          Draft from these
        </Button>
        <span className="text-sm text-muted">{onPitch.length < 3 ? "You need at least 3 cards on the pitch." : `Next you draft 3 of these ${onPitch.length} into your team.`}</span>
      </div>
    </section>
  );
}
