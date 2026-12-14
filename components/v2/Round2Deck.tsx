"use client";
import type { CardType } from "@/lib/v2/types.ts";
import { Button, CARD_HINT, CARD_NAME, CardFace, IdeaView, RoundTitle } from "./bits";
import type { Ctx2 } from "./DraftNight";

const SLOTS: CardType[] = ["question", "setting", "method", "wildcard"];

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

export function Round2Deck({ ctx }: { ctx: Ctx2 }) {
  const { run, act, busy, go } = ctx;
  const hand = run.hand;
  const byId = (id: string | null | undefined) => run.deck.find((c) => c.id === id);
  const made = run.ideas.filter((i) => i.source === "ai-draftday");
  const latest = made.filter((i) => i.dealt === run.batches);
  const dealing = busy === "makeIdeas";

  if (!hand) {
    return (
      <section>
        <RoundTitle round={2} title="Deal the deck" lede="Four kinds of card: a question, a setting, a method and a wildcard. Combine them into ideas." />
        <Button busy={busy === "dealDeck"} onClick={() => act("dealDeck")}>
          Deal the deck
        </Button>
      </section>
    );
  }

  return (
    <section>
      <RoundTitle
        round={2}
        title="Your hand"
        lede="Lock the cards you like: they stay in every idea. Swap the rest. Play the wildcard to borrow from a distant field. Then deal six idea cards."
      >
        <Button kind="ghost" busy={busy === "dealDeck"} onClick={() => act("dealDeck")}>
          New deck
        </Button>
      </RoundTitle>

      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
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
          return (
            <CardFace key={`${t}-${c.id}`} card={c} locked={locked} delay={k * 80}>
              <div className="flex gap-2">
                <SlotButton label={`${locked ? "Unlock" : "Lock"} the ${CARD_NAME[t]} card`} pressed={locked} light={light} busy={busy === "toggleLock"} onClick={() => act("toggleLock", { type: t })}>
                  {locked ? "Locked" : "Lock"}
                </SlotButton>
                {!locked ? (
                  <SlotButton label={`Swap the ${CARD_NAME[t]} card`} light={light} busy={busy === "swapCard"} onClick={() => act("swapCard", { type: t })}>
                    Swap
                  </SlotButton>
                ) : null}
                {t === "wildcard" && !locked ? (
                  <SlotButton label="Take the wildcard back" light busy={busy === "playWildcard"} onClick={() => act("playWildcard", { on: false })}>
                    Remove
                  </SlotButton>
                ) : null}
              </div>
            </CardFace>
          );
        })}
      </div>

      {/* one primary action: deal, or (once there are ideas) go to the pitch */}
      <div className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-hair bg-white/95 p-3 shadow-lg backdrop-blur">
        {made.length ? (
          <>
            <Button onClick={() => go(3)}>See them on the pitch</Button>
            <Button kind="secondary" busy={dealing} onClick={() => act("makeIdeas")}>
              Deal 6 more
            </Button>
            <span className="text-sm text-muted">{made.length} idea cards so far</span>
          </>
        ) : (
          <>
            <Button busy={dealing} onClick={() => act("makeIdeas")}>
              Deal 6 idea cards
            </Button>
            <span className="text-sm text-muted">{dealing ? "Shuffling, and asking a plain prompt what everyone else gets…" : "The first card is your hand as it is; the rest vary the unlocked cards."}</span>
          </>
        )}
      </div>

      {latest.length ? (
        <div className="mt-8">
          <h3 className="text-xl font-bold">Just dealt</h3>
          <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {latest.map((i, k) => (
              <IdeaView key={i.id} idea={i} place={run.measure?.points[i.id]} delay={k * 90} />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
