"use client";
// "Where your ideas sit" on one σ axis.
//   Plain prompt: the plain-AI ideas drawn as one shaded spread (full range light, middle half dark, median line).
//   Draft Day (blue) and Mine (black): one labelled pill per idea, at least 24px to tap; title on hover or tap.
//   "The obvious" zone is −1σ to +1σ around the plain-prompt mean.
import { useEffect, useRef, useState } from "react";
import { BLUE, BLUE_LIGHT, GOLD, GREY, HAIR, INK, sig, type Ranked, type RankedRow } from "@/lib/charts.ts";

const PILL_H = 20;
const PITCH = 26; // vertical distance between stacked pills
const HIT_W = 32; // tap target, wider than the pill
const HIT_H = 26;
const pillW = (code: string) => Math.max(26, code.length * 7.5 + 10);

interface Placed {
  r: RankedRow;
  x: number;
  level: number;
  w: number;
}

/** Greedy stacking: each pill goes on the lowest level where it does not touch its left neighbour. */
function place(rows: RankedRow[], X: (z: number) => number, W: number, pad: number): Placed[] {
  const lastRight: number[] = [];
  return [...rows]
    .sort((a, b) => a.z - b.z)
    .map((r) => {
      const w = pillW(r.code);
      const x = Math.min(W - pad - w / 2, Math.max(pad + w / 2, X(r.z)));
      let level = lastRight.findIndex((right) => x - w / 2 >= right + 4);
      if (level === -1) level = lastRight.length;
      lastRight[level] = x + w / 2;
      return { r, x, level, w };
    });
}

export function NoveltyMap({
  data,
  selectedId,
  onSelect,
  keptIds,
}: {
  data: Ranked;
  selectedId?: string;
  onSelect: (id: string) => void;
  keptIds: string[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  const [hover, setHover] = useState<string | null>(null);
  const [tapped, setTapped] = useState<string | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!tapped) return;
    const t = setTimeout(() => setTapped(null), 2500);
    return () => clearTimeout(t);
  }, [tapped]);

  const { min, max, spread } = data;
  const pad = 14;
  const pxPerSigma = (W - pad * 2) / (max - min);
  const X = (z: number) => pad + (Math.max(min, Math.min(max, z)) - min) * pxPerSigma;

  const dd = place(data.rows.filter((r) => r.source === "ai-draftday"), X, W, pad);
  const mine = place(data.rows.filter((r) => r.source === "human"), X, W, pad);
  const levels = (p: Placed[]) => Math.max(1, ...p.map((d) => d.level + 1));

  // vertical layout
  const zoneLabelY = 12;
  const plainLabelY = 34;
  const bandY = 42;
  const bandH = 16;
  const ddLabelY = bandY + bandH + 22;
  const ddTop = ddLabelY + 8;
  const ddH = levels(dd) * PITCH;
  const mineLabelY = ddTop + ddH + 18;
  const mineTop = mineLabelY + 8;
  const mineH = levels(mine) * PITCH;
  const axisY = mineTop + mineH + 6;
  const H = axisY + 22;
  const pillY = (top: number, level: number) => top + level * PITCH + (PITCH - PILL_H) / 2;
  const ticks = Array.from({ length: max - min + 1 }, (_, i) => min + i);

  const all = [...dd.map((d) => ({ ...d, top: ddTop })), ...mine.map((d) => ({ ...d, top: mineTop }))];
  const tipId = hover ?? tapped;
  const tip = all.find((d) => d.r.id === tipId);
  const mineNote = data.unscored.length ? ` · ${data.unscored.length} need a question` : "";

  const pill = (d: Placed & { top: number }) => {
    const { r, x, w } = d;
    const y = pillY(d.top, d.level);
    const color = r.source === "human" ? INK : BLUE;
    const kept = keptIds.includes(r.id);
    const sel = r.id === selectedId;
    return (
      <g
        key={r.id}
        role="button"
        tabIndex={0}
        aria-label={`${r.code}, ${r.title}, ${sig(r.z)}${r.low ? ", low confidence" : ""}${kept ? ", picked" : ""}`}
        className="cursor-pointer outline-none"
        onClick={() => {
          onSelect(r.id);
          setTapped(r.id);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(r.id);
          }
        }}
        onFocus={() => setHover(r.id)}
        onBlur={() => setHover(null)}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHover(r.id)}
        onPointerLeave={() => setHover(null)}
      >
        <rect x={x - Math.max(HIT_W, w) / 2} y={y + PILL_H / 2 - HIT_H / 2} width={Math.max(HIT_W, w)} height={HIT_H} fill="transparent" />
        {sel ? <rect x={x - w / 2 - 4} y={y - 4} width={w + 8} height={PILL_H + 8} rx={PILL_H / 2 + 4} fill="none" stroke={INK} strokeWidth={1.5} /> : null}
        {kept ? <rect x={x - w / 2 - 1.5} y={y - 1.5} width={w + 3} height={PILL_H + 3} rx={PILL_H / 2 + 1.5} fill="none" stroke={GOLD} strokeWidth={2.5} /> : null}
        <rect
          x={x - w / 2}
          y={y}
          width={w}
          height={PILL_H}
          rx={PILL_H / 2}
          fill={r.low ? "#fff" : color}
          stroke={color}
          strokeWidth={r.low ? 1.5 : 0}
          strokeDasharray={r.low ? "3 2" : undefined}
        />
        <text x={x} y={y + 14} textAnchor="middle" fontSize={11} fontWeight={700} fill={r.low ? color : "#fff"}>
          {r.code}
        </text>
      </g>
    );
  };

  return (
    <div ref={box} className="relative w-full">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Where each idea sits relative to the plain-prompt mean, in σ" className="block select-none">
        {/* the obvious: within 1σ of the plain-prompt mean */}
        <rect x={X(-1)} y={zoneLabelY + 6} width={X(1) - X(-1)} height={axisY - zoneLabelY - 6} fill={BLUE} fillOpacity={0.05} />
        <text x={(X(-1) + X(1)) / 2} y={zoneLabelY} textAnchor="middle" fontSize={11} fill={BLUE}>
          the obvious
        </text>
        {ticks.map((t) => (
          <line key={t} x1={X(t)} x2={X(t)} y1={zoneLabelY + 6} y2={axisY} stroke={t === 0 ? BLUE : HAIR} strokeOpacity={t === 0 ? 0.35 : 1} />
        ))}

        {/* plain prompt as one spread */}
        <text x={pad} y={plainLabelY} fontSize={11} fontWeight={600} fill={GREY}>
          Plain prompt · {data.baseline.length} ideas
        </text>
        {spread ? (
          <g>
            <title>{`Plain prompt: ${data.baseline.length} ideas from ${sig(spread.min)} to ${sig(spread.max)}; middle half ${sig(spread.q1)} to ${sig(spread.q3)}`}</title>
            <rect x={X(spread.min)} y={bandY} width={Math.max(2, X(spread.max) - X(spread.min))} height={bandH} rx={4} fill={BLUE_LIGHT} fillOpacity={0.25} />
            <rect x={X(spread.q1)} y={bandY} width={Math.max(2, X(spread.q3) - X(spread.q1))} height={bandH} rx={2} fill={BLUE_LIGHT} fillOpacity={0.6} />
            <line x1={X(spread.median)} x2={X(spread.median)} y1={bandY - 2} y2={bandY + bandH + 2} stroke={INK} strokeWidth={2} />
          </g>
        ) : null}

        {/* Draft Day */}
        <text x={pad} y={ddLabelY} fontSize={11} fontWeight={600} fill={BLUE}>
          Draft Day · {dd.length}
        </text>
        {dd.map((d) => pill({ ...d, top: ddTop }))}

        {/* Mine */}
        <text x={pad} y={mineLabelY} fontSize={11} fontWeight={600} fill={INK}>
          Mine · {mine.length} scored{mineNote}
        </text>
        {mine.map((d) => pill({ ...d, top: mineTop }))}

        {/* σ axis */}
        <line x1={pad} x2={W - pad} y1={axisY} y2={axisY} stroke={GREY} strokeOpacity={0.6} />
        {ticks.map((t) => (
          <text key={t} x={X(t)} y={axisY + 16} textAnchor="middle" fontSize={11} fill={GREY}>
            {t > 0 ? `+${t}σ` : t < 0 ? `−${-t}σ` : "0σ"}
          </text>
        ))}
      </svg>

      {tip ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 w-max max-w-56 rounded-md bg-ink px-2 py-1 text-xs leading-snug text-white shadow-md"
          style={{
            left: Math.min(W - 8, Math.max(8, tip.x)),
            top: pillY(tip.top, tip.level) - 6,
            transform: `translate(${tip.x < 110 ? "-8px" : tip.x > W - 110 ? "calc(-100% + 8px)" : "-50%"}, -100%)`,
          }}
        >
          <span className="font-semibold">{tip.r.code}</span> {tip.r.title} · {sig(tip.r.z)}
          {tip.r.low ? <span className="text-white/70"> · low confidence</span> : null}
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-5 rounded-full bg-accent" /> Draft Day
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-5 rounded-full bg-ink" /> Mine
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="relative inline-block h-3 w-8 rounded-sm bg-accent-light/25">
            <span className="absolute inset-y-0 left-2 right-2 bg-accent-light/60" />
            <span className="absolute inset-y-0 left-[15px] w-0.5 bg-ink" />
          </span>
          Plain prompt: middle half, median
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-5 rounded-full border-[1.5px] border-dashed border-accent bg-white" /> Low confidence (under 12 words)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-5 rounded-full border-[2.5px] border-gold" /> Picked
        </span>
      </div>
    </div>
  );
}
