"use client";
// The pitch: centre circle = "Everyone's pick", rings outward = Familiar, Fresh, Rare, wings = Uncharted.
// A card's ring comes from its label; its direction only separates cards and has no meaning.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { LABELS, type IdeaCard, type Measure } from "@/lib/v2/types.ts";

const EDGES = [0.2, 0.4, 0.6, 0.8, 1.0]; // outer edge of each label's ring, as a share of the half-pitch

function radiusFor(z: number, labelIndex: number, cuts: number[]): number {
  const inner = labelIndex === 0 ? 0 : EDGES[labelIndex - 1];
  const outer = EDGES[labelIndex];
  const lo = labelIndex === 0 ? cuts[0] - 3 : cuts[labelIndex - 1];
  const hi = labelIndex === 4 ? cuts[3] + 2 : cuts[labelIndex];
  const f = Math.max(0, Math.min(1, (z - lo) / (hi - lo || 1)));
  return inner + (outer - inner) * (0.2 + 0.65 * f);
}

export function Pitch({ ideas, measure, selectedId, onSelect }: { ideas: IdeaCard[]; measure: Measure; selectedId?: string; onSelect: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(900);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const portrait = w < 640;
  const W = portrait ? 560 : 1000;
  const H = portrait ? 900 : 580;
  const pad = 34;
  const hx = W / 2 - pad;
  const hy = H / 2 - pad;

  const placed = useMemo(() => {
    // Direction carries no meaning, so cards are spread evenly round the pitch, in the order the measure gives
    // (keeps similar cards near each other). Plain-prompt dots keep their measured direction.
    const tok = ideas.filter((i) => i.source !== "ai-plain" && measure.points[i.id]).sort((a, b) => measure.points[a.id].angle - measure.points[b.id].angle);
    const even = new Map(tok.map((i, k) => [i.id, -Math.PI / 2 + (k / Math.max(1, tok.length)) * 2 * Math.PI + 0.35]));
    const pts = ideas
      .filter((i) => measure.points[i.id])
      .map((i) => {
        const p = measure.points[i.id];
        const r = radiusFor(p.z, LABELS.indexOf(p.label), p.cuts ?? measure.cuts); // a card rated on its question alone has its own cuts
        const a = even.get(i.id) ?? p.angle;
        return { idea: i, x: W / 2 + r * hx * Math.cos(a), y: H / 2 + r * hy * Math.sin(a), plain: i.source === "ai-plain" };
      });
    // nudge my cards and Draft Day's apart so codes don't overlap (plain dots may overlap)
    const tokens = pts.filter((p) => !p.plain);
    const min = 30;
    for (let it = 0; it < 60; it++) {
      for (let a = 0; a < tokens.length; a++)
        for (let b = a + 1; b < tokens.length; b++) {
          const dx = tokens[b].x - tokens[a].x;
          const dy = tokens[b].y - tokens[a].y;
          const d = Math.hypot(dx, dy) || 0.01;
          if (d < min) {
            const push = (min - d) / 2;
            tokens[a].x -= (dx / d) * push;
            tokens[a].y -= (dy / d) * push;
            tokens[b].x += (dx / d) * push;
            tokens[b].y += (dy / d) * push;
          }
        }
      for (const t of tokens) {
        t.x = Math.max(pad - 10, Math.min(W - pad + 10, t.x));
        t.y = Math.max(pad - 10, Math.min(H - pad + 10, t.y));
      }
    }
    return pts;
  }, [ideas, measure, W, H, hx, hy]);

  const ring = (k: number) => ({ rx: EDGES[k] * hx, ry: EDGES[k] * hy });

  return (
    <div ref={box} className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full rounded-2xl" role="img" aria-label="The pitch: ideas near the centre are what everyone gets; ideas near the edge are ones nobody has thought of">
        <rect width={W} height={H} rx="18" fill="#0e1116" />
        {/* zones, outside in, getting bluer towards the wings */}
        {[4, 3, 2, 1].map((k) => (
          <ellipse key={k} cx={W / 2} cy={H / 2} {...ring(k)} fill="#2557d6" fillOpacity={0.05 + (k - 1) * 0.035} stroke="#ffffff" strokeOpacity="0.18" strokeDasharray="4 6" />
        ))}
        {/* pitch lines */}
        <rect x={pad / 2} y={pad / 2} width={W - pad} height={H - pad} rx="6" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="2" />
        {portrait ? (
          <line x1={pad / 2} y1={H / 2} x2={W - pad / 2} y2={H / 2} stroke="#ffffff" strokeOpacity="0.35" strokeWidth="2" />
        ) : (
          <line x1={W / 2} y1={pad / 2} x2={W / 2} y2={H - pad / 2} stroke="#ffffff" strokeOpacity="0.35" strokeWidth="2" />
        )}
        <ellipse cx={W / 2} cy={H / 2} {...ring(0)} fill="#ffffff" fillOpacity="0.06" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="2" />
        {/* zone names */}
        <text x={W / 2} y={H / 2 + ring(0).ry - 12} textAnchor="middle" fontSize="14" fontWeight="700" fill="#ffffff" fillOpacity="0.9">
          Everyone's pick
        </text>
        {(["Familiar", "Fresh", "Rare"] as const).map((l, k) => (
          <text key={l} x={W / 2} y={H / 2 - ring(k + 1).ry + 18} textAnchor="middle" fontSize="13" fontWeight="600" fill="#ffffff" fillOpacity="0.55">
            {l}
          </text>
        ))}
        <text x={pad} y={pad + 16} fontSize="13" fontWeight="700" fill="#6ea0ff">
          Uncharted
        </text>
        <text x={pad} y={pad + 32} fontSize="12" fill="#ffffff" fillOpacity="0.5">
          nobody's thought of this
        </text>
        <text x={W - pad} y={H - pad - 4} textAnchor="end" fontSize="13" fontWeight="700" fill="#6ea0ff">
          Uncharted
        </text>
        {/* the plain-prompt ideas: the crowd in the middle */}
        {placed
          .filter((p) => p.plain)
          .map((p) => (
            <circle key={p.idea.id} cx={p.x} cy={p.y} r="4" fill="#ffffff" fillOpacity="0.35">
              <title>{`Everyone's pick: ${p.idea.title}`}</title>
            </circle>
          ))}
        {/* my cards and Draft Day's */}
        {placed
          .filter((p) => !p.plain)
          .map((p, k) => {
            const mine = p.idea.source === "human";
            const sel = p.idea.id === selectedId;
            const label = measure.points[p.idea.id].label;
            return (
              <g
                key={p.idea.id}
                role="button"
                tabIndex={0}
                aria-label={`${p.idea.code}: ${p.idea.title}, ${label}`}
                onClick={() => onSelect(p.idea.id)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(p.idea.id))}
                className="kick cursor-pointer focus:outline-none"
                // kicked out from the centre circle to where it lands
                style={{ animationDelay: `${Math.min(k, 20) * 45}ms`, "--kx": `${W / 2 - p.x}px`, "--ky": `${H / 2 - p.y}px` } as CSSProperties}
              >
                <circle cx={p.x} cy={p.y} r="22" fill="transparent" />
                {sel ? <circle cx={p.x} cy={p.y} r="20" fill="none" stroke="#ffffff" strokeWidth="3" /> : null}
                <circle cx={p.x} cy={p.y} r="15" fill={mine ? "#ffffff" : "#6ea0ff"} stroke="#0e1116" strokeWidth="2" />
                <text x={p.x} y={p.y + 4.5} textAnchor="middle" fontSize={p.idea.code.length > 2 ? 11 : 12.5} fontWeight="800" fill="#0e1116">
                  {p.idea.code}
                </text>
                <title>{`${p.idea.code} · ${p.idea.title} · ${label}`}</title>
              </g>
            );
          })}
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-full bg-accent-light ring-2 ring-ink" /> Draft Day card
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-full bg-white ring-2 ring-ink" /> my idea
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-ink/30" /> what a plain prompt gives everyone
        </span>
        <span>Tap a code to see the card. Distance from the centre is the measure; direction just spreads cards out.</span>
      </div>
    </div>
  );
}
