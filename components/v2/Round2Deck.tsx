"use client";
import { useEffect, useState } from "react";
import { mapIsFresh } from "@/lib/v2/rounds.ts";
import type { BranchMap, CardType } from "@/lib/v2/types.ts";
import { BranchMapView, GROUPS } from "./BranchMap";
import { Button, CARD_HINT, CARD_NAME, CardFace, FaceDownCards, IdeaView, RoundTitle, ShufflingDeck, ThrowBall } from "./bits";
import type { Ctx2 } from "./DraftNight";

const SLOTS: CardType[] = ["question", "setting", "method", "wildcard"];
// cards already thrown in this tab: coming back to the deck, or locking a card, does not replay the throw
const thrown = new Set<string>();

function SlotButton({ children, onClick, busy, pressed, light, label }: { children: React.ReactNode; onClick: () => void; busy?: boolean; pressed?: boolean; light?: boolean; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      disabled={busy}
      onClick={onClick}
      className={`min-h-10 flex-1 rounded-lg border-2 px-2 text-sm font-bold transition disabled:opacity-50 ${
        light ? (pressed ? "border-white bg-white text-accent" : "border-white/50 text-white hover:border-white") : pressed ? "border-ink bg-ink text-white" : "border-ink/20 hover:border-ink"
      }`}
    >
      {children}
    </button>
  );
}

const input = "w-full rounded-lg border border-ink/20 bg-white px-3 py-2.5 text-[16px] focus:border-accent focus:outline-none";

/** Which directions start switched off: none on a fresh map; what I left off when I come back to a confirmed one. */
const initialOff = (b: BranchMap | undefined) => new Set(b?.confirmedAt && !b.skipped ? b.items.filter((i) => !b.picked.includes(i.id)).map((i) => i.id) : []);

/** Round 2, step 1: my seed branches into other courts, other players and distant fields; I keep the ones to deal from. */
function MapStage({ ctx, onDealt }: { ctx: Ctx2; onDealt?: () => void }) {
  const { run, act, busy } = ctx;
  const b = run.branches && mapIsFresh(run) ? run.branches : undefined;
  const [off, setOff] = useState<Set<string>>(() => initialOff(b));
  const [adding, setAdding] = useState(false);
  const [mine, setMine] = useState({ group: "court", title: "", text: "" });
  useEffect(() => setOff(initialOff(b)), [b?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawing = busy === "branchSeed";
  const kept = b ? b.items.filter((i) => !off.has(i.id)) : [];
  const toggle = (id: string) =>
    setOff((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const deal = async () => {
    if (await act("dealDeck", { picked: kept.map((k) => k.id) })) onDealt?.();
  };
  const addMine = async () => {
    if (await act("addMyBranch", mine)) {
      setMine({ group: mine.group, title: "", text: "" });
      setAdding(false);
    }
  };
  return (
    <section>
      <RoundTitle
        round={2}
        title="Branch out"
        lede="This is what bugs you, in your words. The map pushes it three ways: to other courts, to other players, and to fields far from sport. Switch off any direction you don't want. The deck is dealt from the ones you keep."
      />
      {!b && !drawing ? (
        <div className="rounded-2xl border border-hair p-5">
          <p>No map yet. Drawing it asks the model to branch your seed into nine directions.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={() => act("branchSeed")}>Draw my map</Button>
            <button type="button" className="text-sm font-semibold text-accent underline" onClick={() => act("skipBranches")}>
              Skip the map and deal from my card as it is
            </button>
          </div>
        </div>
      ) : (
        <>
          <BranchMapView seed={b?.seed ?? run.player.bug} sport={b?.seedSport ?? run.player.sport} items={drawing ? null : (b?.items ?? null)} off={off} onToggle={toggle} />
          {drawing ? <p className="mt-3 text-sm font-semibold">Drawing your map…</p> : null}
          {b && b.lane === "mock" ? <p className="mt-3 text-xs text-muted">Sample mode: these directions are scripted for the handball sample player, not written for your seed.</p> : null}
          {b && !drawing ? (
            <>
              {adding ? (
                <form
                  className="mt-5 grid gap-3 rounded-2xl border border-hair p-4 sm:grid-cols-[10rem_1fr_2fr_auto]"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void addMine();
                  }}
                >
                  <label className="text-sm font-bold">
                    Group
                    <select className={`${input} mt-1`} value={mine.group} onChange={(e) => setMine({ ...mine, group: e.target.value })}>
                      {GROUPS.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm font-bold">
                    Direction
                    <input className={`${input} mt-1`} maxLength={40} value={mine.title} onChange={(e) => setMine({ ...mine, title: e.target.value })} placeholder="e.g. Korfball" />
                  </label>
                  <label className="text-sm font-bold">
                    One line, in your words
                    <input className={`${input} mt-1`} maxLength={140} value={mine.text} onChange={(e) => setMine({ ...mine, text: e.target.value })} />
                  </label>
                  <div className="flex items-end gap-2">
                    <Button type="submit" kind="secondary" busy={busy === "addMyBranch"} disabled={!mine.title.trim()}>
                      Add
                    </Button>
                    <Button kind="ghost" onClick={() => setAdding(false)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : null}
              <div className="z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-hair bg-white/95 p-3 shadow-lg backdrop-blur sm:sticky sm:bottom-3">
                <Button busy={busy === "dealDeck"} disabled={!kept.length} onClick={deal}>
                  {kept.length ? `Deal the deck from ${kept.length} ${kept.length === 1 ? "direction" : "directions"}` : "Keep at least one direction"}
                </Button>
                <Button kind="secondary" busy={drawing} disabled={busy === "dealDeck"} onClick={() => act("branchSeed")}>
                  Branch again
                </Button>
                {!adding ? (
                  <Button kind="ghost" onClick={() => setAdding(true)}>
                    Add my own direction
                  </Button>
                ) : null}
                <span className="basis-full text-sm text-muted sm:basis-0 sm:flex-1">
                  {b.items.length} directions, {kept.length} kept. Nothing is dealt until you press the button.
                </span>
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}

export function Round2Deck({ ctx }: { ctx: Ctx2 }) {
  const { run, act, busy, go } = ctx;
  const hand = run.hand;
  const [mapOpen, setMapOpen] = useState(false);
  const byId = (id: string | null | undefined) => run.deck.find((c) => c.id === id);
  const made = run.ideas.filter((i) => i.source === "ai-draftday");
  const latest = made.filter((i) => i.dealt === run.batches);
  const dealing = busy === "makeIdeas";
  const shuffling = busy === "dealDeck";
  const coreLocked = (["question", "setting", "method"] as CardType[]).every((t) => run.locked.includes(t)) && !run.locked.includes("wildcard");
  const fresh = hand ? SLOTS.map((t) => hand[t]).filter((id): id is string => Boolean(id) && !thrown.has(id!)) : [];
  useEffect(() => {
    // mark as thrown once the throw has had time to play
    const t = setTimeout(() => fresh.forEach((id) => thrown.add(id)), 1400);
    return () => clearTimeout(t);
  });

  const mapDone = mapIsFresh(run) && Boolean(run.branches?.confirmedAt);
  // the map comes first; a night saved before the map existed (a deck, no map) goes straight to its hand
  if ((!hand && !mapDone && !(run.deals > 0 && !run.branches)) || mapOpen) {
    return (
      <>
        {hand ? (
          <div className="mb-3">
            <Button kind="ghost" onClick={() => setMapOpen(false)}>
              Back to my hand
            </Button>
          </div>
        ) : null}
        <MapStage ctx={ctx} onDealt={() => setMapOpen(false)} />
        {shuffling ? (
          <div className="mt-6">
            <ShufflingDeck label="Shuffling a new deck" />
          </div>
        ) : null}
      </>
    );
  }
  if (!hand) {
    return (
      <section>
        <RoundTitle round={2} title="Deal the deck" lede="Four piles: a question, a setting, a method and a wildcard. You get one card from each; combine them into ideas." />
        {shuffling ? (
          <ShufflingDeck />
        ) : (
          <Button onClick={() => act("dealDeck")}>{run.deals ? "Deal the deck again" : "Deal the deck"}</Button>
        )}
      </section>
    );
  }

  return (
    <section>
      <RoundTitle
        round={2}
        title="Your hand"
        lede="One card from each pile. Lock the ones you like: they stay in every idea. Draw again for the rest. Play the wildcard to borrow from a distant field. Then deal six idea cards."
      >
        <Button kind="ghost" busy={busy === "dealDeck"} onClick={() => act("dealDeck")}>
          New deck
        </Button>
      </RoundTitle>

      {run.branches ? (
        <p className="mb-4 text-sm text-muted">
          {run.branches.skipped
            ? "Dealt from your card alone (no map)."
            : `Dealt from ${run.branches.picked.length} ${run.branches.picked.length === 1 ? "direction" : "directions"}: ${run.branches.items.filter((i) => run.branches!.picked.includes(i.id)).map((i) => i.title).join(", ")}.`}{" "}
          {mapIsFresh(run) ? null : <strong className="text-ink">Your card changed since the map was drawn. </strong>}
          <button type="button" className="font-semibold text-accent underline" onClick={() => (mapIsFresh(run) ? setMapOpen(true) : act("branchSeed").then(() => setMapOpen(true)))}>
            {mapIsFresh(run) ? "Change my directions" : "Branch again"}
          </button>
        </p>
      ) : null}
      {shuffling ? <ShufflingDeck label="Shuffling a new deck" /> : null}
      <div className={`grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4 ${shuffling ? "hidden" : ""}`}>
        {SLOTS.map((t, k) => {
          const c = byId(hand[t]);
          const locked = run.locked.includes(t);
          if (!c) {
            return (
              <button
                key={t}
                type="button"
                onClick={() => act("playWildcard", { on: true })}
                disabled={busy === "playWildcard"}
                className="deal flex min-h-[11.5rem] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-accent/60 p-4 text-center text-accent hover:bg-accent/5"
                style={{ animationDelay: `${k * 80}ms` }}
              >
                <span className="text-[11px] font-bold uppercase tracking-[0.16em]">Wildcard</span>
                <span className="mt-2 font-display text-2xl font-extrabold">Play a wildcard</span>
                <span className="mt-1 text-sm text-muted">{CARD_HINT.wildcard}</span>
              </button>
            );
          }
          const light = t === "wildcard";
          const pile = run.deck.filter((d) => d.type === t);
          const pos = pile.findIndex((d) => d.id === c.id) + 1;
          const isNew = !thrown.has(c.id);
          // the dealer sits bottom left: later slots are longer throws; a single redraw is thrown at once
          const order = fresh.indexOf(c.id);
          const fly = isNew ? { dx: 150 + k * 60, delay: fresh.length > 1 ? order * 260 : 0 } : null;
          return (
            <div key={`${t}-${c.id}`} className="relative">
              {/* the rest of the pile, peeking out behind the card */}
              <span aria-hidden className={`absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-2xl border-2 ${light ? "border-accent/40 bg-accent/20" : "border-ink/25 bg-wash"}`} />
              <span aria-hidden className={`absolute inset-0 translate-x-0.5 translate-y-0.5 rounded-2xl border-2 ${light ? "border-accent/60 bg-accent/30" : "border-ink/40 bg-white"}`} />
              {fly ? <ThrowBall dx={fly.dx} delay={fly.delay} /> : null}
            <CardFace card={c} locked={locked} throwFrom={fly}>
              <p className={`-mt-1 mb-2 text-[11px] font-semibold ${light ? "text-white/70" : "text-muted"}`}>
                Card {pos} of {pile.length} in this pile
              </p>
              <div className="flex gap-2">
                <SlotButton label={`${locked ? "Unlock" : "Lock"} the ${CARD_NAME[t]} card`} pressed={locked} light={light} busy={busy === "toggleLock"} onClick={() => act("toggleLock", { type: t })}>
                  {locked ? "Locked" : "Lock"}
                </SlotButton>
                {!locked ? (
                  <SlotButton label={`Draw another ${CARD_NAME[t]} card`} light={light} busy={busy === "swapCard"} onClick={() => act("swapCard", { type: t })}>
                    Draw again
                  </SlotButton>
                ) : null}
                {t === "wildcard" && !locked ? (
                  <SlotButton label="Take the wildcard back" light busy={busy === "playWildcard"} onClick={() => act("playWildcard", { on: false })}>
                    Remove
                  </SlotButton>
                ) : null}
              </div>
            </CardFace>
            </div>
          );
        })}
      </div>

      {/* one primary action: deal, or (once there are ideas) go to the pitch */}
      <div className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-hair bg-white/95 p-3 shadow-lg backdrop-blur">
        {made.length ? (
          <>
            <Button onClick={() => go(3)}>See them on the pitch</Button>
            <Button kind="secondary" busy={dealing} onClick={() => act("makeIdeas")}>
              {run.locked.length === 4 ? "Deal 1 more" : "Deal 6 more"}
            </Button>
            <span className="text-sm text-muted">{made.length} idea cards so far</span>
          </>
        ) : (
          <>
            <Button busy={dealing} onClick={() => act("makeIdeas")}>
              {run.locked.length === 4 ? "Deal 1 idea card" : "Deal 6 idea cards"}
            </Button>
            <span className="text-sm text-muted">
              {run.locked.length === 4
                ? "All four cards are locked, so there is only one idea to deal. Unlock one for six."
                : coreLocked
                  ? "Three cards locked: the first idea is your hand, the rest try it through different wildcards."
                  : "The first idea is your hand as it is; the rest vary the unlocked cards."}
            </span>
          </>
        )}
      </div>

      {dealing ? (
        <div className="mt-8">
          <FaceDownCards n={run.locked.length === 4 ? 1 : 6} label="Writing your idea cards" />
        </div>
      ) : latest.length ? (
        <div className="mt-8">
          <h3 className="text-xl font-bold">Just dealt</h3>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {latest.map((i, k) => (
              <IdeaView key={i.id} idea={i} measure={run.measure} delay={k * 90} />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
