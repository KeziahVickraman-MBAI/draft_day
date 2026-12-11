"use client";
// "Where your ideas sit": one σ axis. Plain-prompt AI ideas (what everyone gets) stack below the line,
// Draft Day prospects and my ideas stack above it. The selected idea is ringed and called out.
import { useEffect, useRef, useState } from "react";
import { BLUE, BLUE_LIGHT, GREY, HAIR, INK, sig, type Ranked } from "@/lib/charts.ts";

const R = 4; // dot radius
const STEP = 9; // stack spacing

export function NoveltyMap({ data, selectedId, onSelect, keptIds }: { data: Ranked; selectedId?: string; onSelect: (id: string) => void; keptIds: string[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { min, max } = data;
  const padX = 14;
  const pxPerSigma = (W - padX * 2) / (max - min);
  const X = (z: number) => padX + (Math.max(min, Math.min(max, z)) - min) * pxPerSigma;
  // bin width chosen so neighbouring columns never overlap
  const bin = Math.max(0.1, (STEP + 1) / pxPerSigma);
  const col = (z: number) => Math.round((Math.max(min, Math.min(max, z)) - min) / bin);

  const stack = <T,>(items: T[], z: (t: T) => number) => {
    const h = new Map<number, number>();
    return items.map((t) => {
      const c = col(z(t));
      const k = h.get(c) ?? 0;
      h.set(c, k + 1);
      return { t, x: padX + c * bin * pxPerSigma, k };
    });
  };

  const below = stack(data.baseline, (z) => z);
  const above = stack([...data.rows].sort((a, b) => (a.source === b.source ? 0 : a.source === "human" ? 1 : -1)), (r) => r.z);
  const upH = Math.max(3, ...above.map((d) => d.k + 1)) * STEP + 34;
  const downH = Math.max(3, ...below.map((d) => d.k + 1)) * STEP + 30;
  const axisY = upH;
  const H = upH + downH + 18;
  const ticks = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const sel = above.find((d) => d.t.id === selectedId);
  const selTop = sel ? Math.max(...above.filter((d) => d.x === sel.x).map((d) => d.k)) : 0;

  return (
    <div ref={box} className="w-full">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Where each idea sits relative to the plain-prompt mean, in σ" className="block select-none">
        {/* the obvious zone */}
        <rect x={X(-1)} y={8} width={X(1) - X(-1)} height={H - 26} fill={BLUE} fillOpacity={0.06} rx={6} />
        <text x={(X(-1) + X(1)) / 2} y={22} textAnchor="middle" fontSize={11} fill={BLUE}>
          the obvious
        </text>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={X(t)} x2={X(t)} y1={8} y2={H - 18} stroke={t === 0 ? BLUE : HAIR} strokeOpacity={t === 0 ? 0.35 : 1} />
            <text x={X(t)} y={H - 4} textAnchor="middle" fontSize={11} fill={GREY} fontFamily="ui-monospace, monospace">
              {t > 0 ? `+${t}σ` : t < 0 ? `−${-t}σ` : "0σ"}
            </text>
          </g>
        ))}
        <line x1={padX} x2={W - padX} y1={axisY} y2={axisY} stroke={GREY} strokeOpacity={0.5} />

        {/* plain AI: what a plain prompt gives everyone */}
        {below.map((d, i) => (
          <circle key={i} cx={d.x} cy={axisY + 10 + d.k * STEP} r={R - 0.5} fill="#fff" stroke={BLUE_LIGHT} strokeWidth={1.4}>
            <title>{`Plain AI idea · ${sig(d.t)}`}</title>
          </circle>
        ))}

        {/* Draft Day + mine */}
        {above.map((d) => {
          const kept = keptIds.includes(d.t.id);
          return (
            <g key={d.t.id} onClick={() => onSelect(d.t.id)} className="cursor-pointer">
              <circle cx={d.x} cy={axisY - 10 - d.k * STEP} r={STEP / 2 + 1} fill="transparent" />
              <circle
                cx={d.x}
                cy={axisY - 10 - d.k * STEP}
                r={R}
                fill={d.t.source === "human" ? INK : BLUE}
                stroke={kept ? "#b8860b" : "#fff"}
                strokeWidth={kept ? 2 : 1}
              >
                <title>{`${d.t.code} · ${d.t.title} · ${sig(d.t.z)}`}</title>
              </circle>
            </g>
          );
        })}
        {sel ? (
          <g pointerEvents="none">
            <circle cx={sel.x} cy={axisY - 10 - sel.k * STEP} r={R + 4} fill="none" stroke={INK} strokeWidth={2} />
            <text
              x={Math.min(W - padX, Math.max(padX, sel.x))}
              y={axisY - 10 - selTop * STEP - 12}
              textAnchor={sel.x > W - 60 ? "end" : sel.x < 60 ? "start" : "middle"}
              fontSize={12}
              fontWeight={700}
              fill={INK}
            >
              {sel.t.code} {sig(sel.t.z)}
            </text>
          </g>
        ) : null}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full bg-accent" /> Draft Day
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full bg-ink" /> Mine
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full border border-accent-light bg-white" /> Plain prompt (what everyone gets)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-full border-2 border-gold" /> Kept
        </span>
      </div>
    </div>
  );
}
