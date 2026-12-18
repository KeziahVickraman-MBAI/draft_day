"use client";
// The divergence map: my seed in the middle, three groups of directions around it. Each direction is a toggle.
// From md up it is a radial mind map; on phones the same map is a tree, so nothing is squeezed.
import type { Branch, BranchGroup } from "@/lib/v2/types.ts";

export const GROUPS: { id: BranchGroup; name: string; hint: string }[] = [
  { id: "court", name: "Other courts", hint: "the same problem in other sports, levels or places" },
  { id: "player", name: "Other players", hint: "the same problem from someone else's seat" },
  { id: "field", name: "Distant fields", hint: "fields outside sport that already deal with it" },
];

// Radial layout in a 100 × 78 box (x and y are in the same units): the seed in the middle, courts in a row above,
// players in a column on the right, fields in a column on the left. Chips are 22 wide and 12 tall at the narrowest size.
const W = 22;
const H = 78; // box height in the same units as its width, so a unit is the same on both axes
const top = (y: number) => `${(y / H) * 100}%`;
const SEED = { x: 50, y: 50, w: 28 };
const MAX_RADIAL = 4; // more than this in one group and the tree is used at every width

function place(g: BranchGroup, n: number): { x: number; y: number }[] {
  if (g === "court") {
    const step = n <= 3 ? 28 : 74 / (n - 1);
    return Array.from({ length: n }, (_, k) => ({ x: 50 + (k - (n - 1) / 2) * step, y: 14 }));
  }
  const step = n <= 3 ? 16 : 13;
  const x = g === "player" ? 87 : 13;
  return Array.from({ length: n }, (_, k) => ({ x, y: 36 + k * step }));
}
const heading = (g: BranchGroup) => (g === "court" ? { x: 50, y: 3 } : { x: g === "player" ? 87 : 13, y: 26 });

interface Props {
  seed: string;
  sport: string;
  /** null while the map is being drawn */
  items: Branch[] | null;
  off: Set<string>;
  onToggle: (id: string) => void;
}

function chipClass(on: boolean) {
  return on ? "border-2 border-accent bg-white text-ink shadow-sm" : "border-2 border-dashed border-ink/25 bg-wash text-muted";
}

function Chip({ b, on, onToggle, tree }: { b: Branch; on: boolean; onToggle: () => void; tree?: boolean }) {
  const mine = b.source === "human";
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={`w-full rounded-xl px-3 py-2 text-left transition hover:border-accent ${tree ? "min-h-11" : ""} ${chipClass(on)}`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className={`text-[13px] font-bold leading-tight ${mine ? "mine" : ""} ${on ? "" : "line-through decoration-ink/40"}`}>{b.title}</span>
        {mine ? <span className="shrink-0 rounded bg-ink px-1 py-px text-[9px] font-bold uppercase tracking-wider text-white">Mine</span> : null}
      </span>
      {b.text ? <span className={`mt-0.5 block text-[11px] leading-snug text-muted ${tree ? "" : "line-clamp-3"}`}>{b.text}</span> : null}
      <span className="sr-only">{on ? "Kept. Press to leave it off." : "Off. Press to keep it."}</span>
    </button>
  );
}

function Seed({ seed, sport }: { seed: string; sport: string }) {
  return (
    <div className="rounded-2xl bg-ink p-4 text-white">
      <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">Your seed</div>
      <p className="mine mt-1 line-clamp-4 text-[15px] leading-snug">{seed || "…"}</p>
      <p className="mt-2 line-clamp-1 text-[11px] font-semibold text-white/60">{sport}</p>
    </div>
  );
}

export function BranchMapView({ seed, sport, items, off, onToggle }: Props) {
  const by = (g: BranchGroup) => (items ?? []).filter((i) => i.group === g);
  const radialOk = GROUPS.every((g) => by(g.id).length <= MAX_RADIAL);
  const slots = (g: BranchGroup) => (items ? by(g) : Array.from({ length: 3 }, (_, k) => ({ id: `ph${g}${k}` })));
  return (
    <div>
      {/* md and up: the radial map */}
      <div className={`relative mx-auto hidden w-full max-w-4xl ${radialOk ? "md:block" : ""}`} style={{ aspectRatio: `100 / ${H}` }}>
        <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
          {GROUPS.map((g) => {
            const list = slots(g.id);
            return place(g.id, list.length).map((pt, k) => {
              const kept = items ? !off.has(list[k].id) : false;
              // centre to centre: the seed and the chips sit on top of the line, so its ends are hidden
              const from = { x: SEED.x, y: SEED.y };
              const to = pt;
              return (
                <line
                  key={list[k].id}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={kept ? "#2557d6" : "#9ca3af"}
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeDasharray={kept || !items ? undefined : "3 3"}
                  vectorEffect="non-scaling-stroke"
                />
              );
            });
          })}
        </svg>
        <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${SEED.x}%`, top: top(SEED.y), width: `${SEED.w}%` }}>
          <Seed seed={seed} sport={sport} />
        </div>
        {GROUPS.map((g) => {
          const list = slots(g.id);
          const h = heading(g.id);
          const kept = items ? by(g.id).filter((i) => !off.has(i.id)).length : null;
          return (
            <div key={g.id}>
              <span
                title={g.hint}
                className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border-2 border-ink bg-white px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider"
                style={{ left: `${h.x}%`, top: top(h.y) }}
              >
                {g.name}
                {kept !== null ? <span className="ml-1.5 font-semibold normal-case tracking-normal text-muted">{kept} of {list.length} kept</span> : null}
              </span>
              {place(g.id, list.length).map((pt, k) => {
                const b = items ? (list[k] as Branch) : null;
                return (
                  <div key={list[k].id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${pt.x}%`, top: top(pt.y), width: `${W}%` }}>
                    {b ? (
                      <Chip b={b} on={!off.has(b.id)} onToggle={() => onToggle(b.id)} />
                    ) : (
                      <div aria-hidden className="waiting h-14 rounded-xl border-2 border-dashed border-ink/25 bg-wash" style={{ animationDelay: `${k * 160}ms` }} />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* below md: the same map as a tree */}
      <div className={radialOk ? "md:hidden" : ""}>
        <Seed seed={seed} sport={sport} />
        {GROUPS.map((g) => {
          const list = slots(g.id);
          return (
            <section key={g.id} className="ml-3 mt-4 border-l-2 border-ink pl-4" aria-label={g.name}>
              <h3 className="-ml-[1.35rem] mb-2 inline-block rounded-full border-2 border-ink bg-white px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider">{g.name}</h3>
              <p className="mb-2 text-xs text-muted">{g.hint}</p>
              <ul className="space-y-2">
                {list.map((it, k) => {
                  const b = items ? (it as Branch) : null;
                  return (
                    <li key={it.id} className="relative">
                      <span aria-hidden className="absolute -left-4 top-6 h-0.5 w-4 bg-ink/40" />
                      {b ? <Chip b={b} on={!off.has(b.id)} onToggle={() => onToggle(b.id)} tree /> : <div aria-hidden className="waiting h-16 rounded-xl border-2 border-dashed border-ink/25 bg-wash" style={{ animationDelay: `${k * 160}ms` }} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
