// The two report figures as standalone SVG strings (same code renders in the app and in the export).
//   Court chart (cover): handball court, crosshair at the mean, rings at +1σ/+2σ/+3σ.
//   Strip chart (Figure 5): three rows on a 0–5σ axis, gold tick at each group mean.
import { LOW_CONFIDENCE_WORDS, needsQuestion, wordCount } from "./novelty.ts";
import type { Run, Source } from "./types.ts";

export const INK = "#0e1116";
export const BLUE = "#2557d6";
export const BLUE_LIGHT = "#6ea0ff";
export const GREY = "#6b7280";
export const HAIR = "#e5e7eb";
export const GOLD = "#b8860b"; // 3.2:1 on white
const FONT = "Inter, 'Inter Tight', Helvetica, Arial, sans-serif";

export interface ChartPoint {
  code: string;
  title: string;
  source: Source;
  z: number;
  dist: number;
  angle: number;
}

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
export const sig = (z: number) => (Math.abs(z) < 0.05 ? "0.0σ" : `${z >= 0 ? "+" : "−"}${Math.abs(z).toFixed(1)}σ`);

export function chartPoints(run: Run, opts: { includeParked?: boolean } = {}): ChartPoint[] {
  const nov = run.novelty;
  if (!nov) return [];
  return run.ideas
    .filter((i) => nov.points[i.id] && !needsQuestion(i) && (opts.includeParked !== false || !i.parked))
    .map((i) => ({ code: i.code, title: i.title, source: i.source, ...nov.points[i.id] }));
}

// ---------------------------------------------------------------- ranked view (in-app decision chart)

export interface RankedRow {
  id: string;
  code: string;
  title: string;
  question: string;
  source: Source;
  z: number;
  words: number; // words in the scored text (title + question)
  low: boolean; // fewer than LOW_CONFIDENCE_WORDS words: low-confidence score
}

export interface Spread {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
}

export interface Ranked {
  rows: RankedRow[]; // Draft Day prospects and my ideas, furthest from the mean first
  unscored: { id: string; code: string; title: string; source: Source }[]; // my ideas still waiting for a question
  baseline: number[]; // z of every plain-AI idea (the reference distribution)
  spread: Spread | null; // the plain-prompt ideas as one distribution
  min: number; // axis bounds in σ
  max: number;
  means: Partial<Record<Source, { mean: number; n: number }>>;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function spreadOf(zs: number[]): Spread | null {
  if (!zs.length) return null;
  const s = [...zs].sort((a, b) => a - b);
  return { min: s[0], q1: quantile(s, 0.25), median: quantile(s, 0.5), q3: quantile(s, 0.75), max: s[s.length - 1] };
}

/** Everything the in-app chart and list need. Parked ideas are left out; my ideas without a question are listed as unscored. */
export function rankedIdeas(run: Run): Ranked {
  const nov = run.novelty;
  const empty: Ranked = { rows: [], unscored: [], baseline: [], spread: null, min: -2, max: 4, means: {} };
  if (!nov) return empty;
  const unscored = run.ideas
    .filter((i) => !i.parked && needsQuestion(i))
    .map((i) => ({ id: i.id, code: i.code, title: i.title, source: i.source }));
  const withZ = run.ideas.filter((i) => nov.points[i.id] && Number.isFinite(nov.points[i.id].z) && !i.parked && !needsQuestion(i));
  const rows = withZ
    .filter((i) => i.source !== "ai-plain")
    .map((i) => {
      const words = wordCount(i);
      return { id: i.id, code: i.code, title: i.title, question: i.question, source: i.source, z: nov.points[i.id].z, words, low: words < LOW_CONFIDENCE_WORDS };
    })
    .sort((a, b) => b.z - a.z);
  const baseline = withZ.filter((i) => i.source === "ai-plain").map((i) => nov.points[i.id].z);
  const all = [...baseline, ...rows.map((r) => r.z)];
  const means: Ranked["means"] = {};
  for (const src of ["ai-plain", "ai-draftday", "human"] as Source[]) {
    const zs = withZ.filter((i) => i.source === src).map((i) => nov.points[i.id].z);
    if (zs.length) means[src] = { mean: zs.reduce((a, b) => a + b, 0) / zs.length, n: zs.length };
  }
  return {
    rows,
    unscored,
    baseline,
    spread: spreadOf(baseline),
    min: Math.max(-3, Math.min(-1, Math.floor(Math.min(0, ...all)))),
    max: Math.min(8, Math.max(3, Math.ceil(Math.max(0, ...all)))),
    means,
  };
}

/** How many plain-AI ideas sit closer to the mean than z: "further out than k of n". */
export function furtherThan(z: number, baseline: number[]): { k: number; n: number } {
  return { k: baseline.filter((b) => b < z).length, n: baseline.length };
}

// ---------------------------------------------------------------- court chart

export interface CourtOptions {
  theme?: "dark" | "light";
  mu0?: number;
  sigma0?: number;
  method?: string;
  bare?: boolean; // no legend (hero line-art)
}

export function courtSvg(points: ChartPoint[], opts: CourtOptions = {}): string {
  const dark = opts.theme !== "light";
  const bg = dark ? INK : "#ffffff";
  const line = dark ? "#3a4150" : "#c9ced6";
  const text = dark ? "#e5e7eb" : INK;
  const muted = dark ? "#9aa3b2" : GREY;
  const ring = dark ? BLUE_LIGHT : BLUE;

  // court: 20 m × 40 m, portrait; 15 px per metre
  const s = 15;
  const pad = 20;
  const W = 20 * s + pad * 2;
  const courtH = 40 * s;
  const legendH = opts.bare ? 0 : 86;
  const H = courtH + pad * 2 + legendH;
  const x0 = pad;
  const y0 = pad;
  const cx = x0 + 10 * s;
  const cy = y0 + 20 * s;
  const R0 = 30; // radius of the shaded "mean" disc = baseline mean distance μ₀
  const U = 36; // px per σ beyond the mean

  const radius = (p: ChartPoint) => {
    if (p.z <= 0) {
      const mu = opts.mu0 && opts.mu0 > 0 ? opts.mu0 : 1;
      return Math.max(3, Math.min(R0, (R0 * p.dist) / mu));
    }
    return R0 + p.z * U;
  };

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" role="img" aria-labelledby="court-title court-desc">`,
    `<title id="court-title">Distance from the mean, on a handball court</title>`,
    `<desc id="court-desc">Each dot is an idea. The crosshair is the centroid of plain-prompt AI ideas. The shaded disc is the baseline mean distance; rings are +1σ, +2σ and +3σ beyond it.</desc>`,
    `<rect width="${W}" height="${H}" fill="${bg}"/>`,
  );

  // court lines
  const goalArea = (top: boolean) => {
    // handball 6 m area: quarter circles (r = 6 m) round each post + 3 m straight
    const yLine = top ? y0 : y0 + courtH;
    const dir = top ? 1 : -1;
    const pL = x0 + 8.5 * s;
    const pR = x0 + 11.5 * s;
    const r = 6 * s;
    const sweep = top ? 0 : 1;
    return `<path d="M ${pL - r} ${yLine} A ${r} ${r} 0 0 ${sweep} ${pL} ${yLine + dir * r} L ${pR} ${yLine + dir * r} A ${r} ${r} 0 0 ${sweep} ${pR + r} ${yLine}" fill="none" stroke="${line}" stroke-width="1.5"/>`;
  };
  const nineM = (top: boolean) => {
    const yLine = top ? y0 : y0 + courtH;
    const dir = top ? 1 : -1;
    const pL = x0 + 8.5 * s;
    const pR = x0 + 11.5 * s;
    const r = 9 * s;
    const sweep = top ? 0 : 1;
    // clip the 9 m arcs at the sidelines
    const dx = 8.5 * s;
    const dy = Math.sqrt(Math.max(0, r * r - dx * dx));
    return `<path d="M ${x0} ${yLine + dir * dy} A ${r} ${r} 0 0 ${sweep} ${pL} ${yLine + dir * r} L ${pR} ${yLine + dir * r} A ${r} ${r} 0 0 ${sweep} ${x0 + 20 * s} ${yLine + dir * dy}" fill="none" stroke="${line}" stroke-width="1" stroke-dasharray="6 6"/>`;
  };
  out.push(
    `<rect x="${x0}" y="${y0}" width="${20 * s}" height="${courtH}" fill="none" stroke="${line}" stroke-width="1.5" rx="2"/>`,
    `<line x1="${x0}" y1="${cy}" x2="${x0 + 20 * s}" y2="${cy}" stroke="${line}" stroke-width="1"/>`,
    goalArea(true),
    goalArea(false),
    nineM(true),
    nineM(false),
    `<line x1="${x0 + 8.5 * s}" y1="${y0 - 2}" x2="${x0 + 11.5 * s}" y2="${y0 - 2}" stroke="${muted}" stroke-width="4" stroke-linecap="round"/>`,
    `<line x1="${x0 + 8.5 * s}" y1="${y0 + courtH + 2}" x2="${x0 + 11.5 * s}" y2="${y0 + courtH + 2}" stroke="${muted}" stroke-width="4" stroke-linecap="round"/>`,
  );

  // mean disc + rings
  out.push(`<circle cx="${cx}" cy="${cy}" r="${R0}" fill="${ring}" fill-opacity="${dark ? 0.22 : 0.12}" stroke="${ring}" stroke-width="1.5"/>`);
  for (const k of [1, 2, 3]) {
    out.push(`<circle cx="${cx}" cy="${cy}" r="${R0 + k * U}" fill="none" stroke="${ring}" stroke-opacity="0.7" stroke-width="1" stroke-dasharray="4 4"/>`);
    out.push(`<text x="${cx + 4}" y="${cy - R0 - k * U - 3}" font-size="10" fill="${ring}">${k}σ</text>`);
  }
  out.push(
    `<line x1="${cx - 9}" y1="${cy}" x2="${cx + 9}" y2="${cy}" stroke="${text}" stroke-width="2"/>`,
    `<line x1="${cx}" y1="${cy - 9}" x2="${cx}" y2="${cy + 9}" stroke="${text}" stroke-width="2"/>`,
  );

  // place points: main PCA axis runs along the court's length
  const placed = points.map((p) => {
    const r = radius(p);
    let x = cx + r * Math.sin(p.angle);
    let y = cy - r * Math.cos(p.angle);
    const clamped = x < x0 + 6 || x > x0 + 20 * s - 6 || y < y0 + 6 || y > y0 + courtH - 6;
    x = Math.max(x0 + 6, Math.min(x0 + 20 * s - 6, x));
    y = Math.max(y0 + 6, Math.min(y0 + courtH - 6, y));
    return { p, x, y, clamped };
  });

  // dotted leader to the two furthest ideas (as on the cover)
  const far = [...placed].filter((q) => q.p.source !== "ai-plain").sort((a, b) => b.p.z - a.p.z).slice(0, 2);
  for (const q of far) out.push(`<line x1="${cx}" y1="${cy}" x2="${q.x}" y2="${q.y}" stroke="${muted}" stroke-width="1" stroke-dasharray="2 3"/>`);

  // draw: plain AI first (underneath), then Draft Day, then mine
  const order: Source[] = ["ai-plain", "ai-draftday", "human"];
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  for (const src of order) {
    for (const q of placed.filter((v) => v.p.source === src)) {
      const tip = `${q.p.code} · ${q.p.title} · ${sig(q.p.z)}${q.clamped ? " (beyond the court edge)" : ""}`;
      if (src === "ai-plain") {
        out.push(`<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="4" fill="${BLUE_LIGHT}" stroke="${bg}" stroke-width="1.5"><title>${esc(tip)}</title></circle>`);
        continue;
      }
      const fill = src === "human" ? (dark ? "#ffffff" : INK) : BLUE;
      const stroke = src === "human" ? bg : BLUE_LIGHT;
      out.push(`<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="5" fill="${fill}" stroke="${stroke}" stroke-width="1.5"><title>${esc(tip)}</title></circle>`);
      // label, nudged to avoid earlier labels
      const w = q.p.code.length * 6.5 + 2;
      const hit = (lx: number, ly: number) =>
        lx < x0 || lx + w > x0 + 20 * s || boxes.some((b) => lx < b.x + b.w && lx + w > b.x && ly - 10 < b.y && ly > b.y - b.h);
      const tries = [
        [q.x + 8, q.y + 4],
        [q.x - 8 - w, q.y + 4],
        [q.x - w / 2, q.y - 9],
        [q.x - w / 2, q.y + 17],
        [q.x + 8, q.y + 15],
        [q.x - 8 - w, q.y + 15],
        [q.x + 8, q.y - 7],
        [q.x - 8 - w, q.y - 7],
      ];
      let [lx, ly] = tries.find(([a, b]) => !hit(a, b)) ?? tries[0];
      boxes.push({ x: lx, y: ly, w, h: 10 });
      out.push(`<text x="${f1(lx)}" y="${f1(ly)}" font-size="11" font-weight="600" fill="${text}">${esc(q.p.code)}</text>`);
      if (far.includes(q)) out.push(`<text x="${f1(lx + 4)}" y="${f1(ly + 13)}" font-size="10" fill="${muted}">${sig(q.p.z)}</text>`);
    }
  }

  if (opts.bare) {
    out.push(`</svg>`);
    return out.join("\n");
  }
  // legend
  const ly0 = y0 + courtH + pad + 8;
  const lg = (y: number, dot: string, label: string) =>
    `${dot}<text x="${x0 + 16}" y="${y + 4}" font-size="11" fill="${muted}">${esc(label)}</text>`;
  const counts = (src: Source) => points.filter((p) => p.source === src).length;
  out.push(
    lg(ly0, `<circle cx="${x0 + 5}" cy="${ly0}" r="5" fill="${dark ? "#ffffff" : INK}"/>`, `H · my ideas (${counts("human")})`),
    lg(ly0 + 16, `<circle cx="${x0 + 5}" cy="${ly0 + 16}" r="5" fill="${BLUE}" stroke="${BLUE_LIGHT}" stroke-width="1.5"/>`, `P · Draft Day prospects (${counts("ai-draftday")})`),
    lg(ly0 + 32, `<circle cx="${x0 + 5}" cy="${ly0 + 32}" r="4" fill="${BLUE_LIGHT}"/>`, `A · plain-prompt AI (${counts("ai-plain")})`),
    `<text x="${x0}" y="${ly0 + 52}" font-size="10" fill="${muted}">+ crosshair: the mean (the obvious paper). Disc: mean baseline</text>`,
    `<text x="${x0}" y="${ly0 + 65}" font-size="10" fill="${muted}">distance; rings +1σ, +2σ, +3σ beyond it.${opts.method ? ` ${esc(opts.method.split("/").pop() || opts.method)}.` : ""}</text>`,
  );
  out.push(`</svg>`);
  return out.join("\n");
}

// ---------------------------------------------------------------- strip chart

export function stripSvg(points: ChartPoint[], opts: { theme?: "light" | "dark" } = {}): string {
  const dark = opts.theme === "dark";
  const bg = dark ? INK : "#ffffff";
  const text = dark ? "#e5e7eb" : INK;
  const muted = dark ? "#9aa3b2" : GREY;
  const hair = dark ? "#3a4150" : HAIR;
  const band = dark ? "#16213a" : "#eef3fd";
  const blue = dark ? BLUE_LIGHT : BLUE;
  const humanFill = dark ? "#ffffff" : INK;
  const W = 720;
  const H = 300;
  const left = 190;
  const right = W - 30;
  const maxZ = 5;
  // Report Figure 5 starts at 0σ; baseline ideas sit on both sides of 0 by construction,
  // so the axis starts at −2σ when needed rather than hiding them.
  const minZ = points.some((p) => p.z < 0) ? -2 : 0;
  const X = (z: number) => left + ((Math.max(minZ, Math.min(maxZ, z)) - minZ) / (maxZ - minZ)) * (right - left);
  const rows: { src: Source; label: string; y: number }[] = [
    { src: "ai-plain", label: "Plain-prompt AI (A)", y: 80 },
    { src: "ai-draftday", label: "Draft Day prospects (P)", y: 150 },
    { src: "human", label: "My ideas, no AI (H)", y: 220 },
  ];
  const axisY = 262;
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" role="img" aria-labelledby="strip-title">`,
    `<title id="strip-title">Deviation from the mean by source, in standard deviations of the plain-prompt baseline</title>`,
    `<rect width="${W}" height="${H}" fill="${bg}"/>`,
    `<rect x="${X(minZ < 0 ? -1 : 0)}" y="36" width="${X(1) - X(minZ < 0 ? -1 : 0)}" height="${axisY - 36}" fill="${band}"/>`,
    `<text x="${X(minZ < 0 ? -1 : 0)}" y="28" font-size="11" fill="${blue}">within 1σ of the mean</text>`,
    `<line x1="${X(0)}" y1="36" x2="${X(0)}" y2="${axisY}" stroke="${blue}" stroke-opacity="0.35" stroke-width="1"/>`,
  );
  for (const r of rows) {
    out.push(`<line x1="${left}" y1="${r.y}" x2="${right}" y2="${r.y}" stroke="${hair}" stroke-width="1"/>`);
    out.push(`<text x="16" y="${r.y + 4}" font-size="12" font-weight="600" fill="${text}">${esc(r.label)}</text>`);
    const pts = points.filter((p) => p.source === r.src).sort((a, b) => a.z - b.z);
    if (!pts.length) {
      out.push(`<text x="${left + 6}" y="${r.y - 6}" font-size="10" fill="${muted}">no ideas yet</text>`);
      continue;
    }
    // dots, nudged vertically when they collide
    const placed: { x: number; y: number }[] = [];
    let lastAbove = -1e9;
    let lastBelow = -1e9;
    pts.forEach((p, i) => {
      const x = X(p.z);
      let y = r.y;
      const near = placed.filter((q) => Math.abs(q.x - x) < 8).length;
      if (near) y = r.y + (near % 2 ? -1 : 1) * Math.min(2, Math.ceil(near / 2)) * 5;
      placed.push({ x, y });
      const clampNote = p.z < minZ ? ` (below ${minZ}σ, drawn at ${minZ}σ)` : p.z > maxZ ? " (beyond 5σ, drawn at 5σ)" : "";
      const tip = `${p.code} · ${p.title} · ${sig(p.z)}${clampNote}`;
      const dot =
        r.src === "ai-plain"
          ? `<circle cx="${f1(x)}" cy="${f1(y)}" r="5" fill="${bg}" stroke="${blue}" stroke-width="1.5">`
          : `<circle cx="${f1(x)}" cy="${f1(y)}" r="5.5" fill="${r.src === "human" ? humanFill : blue}" stroke="${bg}" stroke-width="1.5">`;
      out.push(`${dot}<title>${esc(tip)}</title></circle>`);
      // labels alternate above/below; skip when they would overlap
      const w = p.code.length * 6.5 + 4;
      const above = i % 2 === 0;
      if (above && x - lastAbove > w) {
        out.push(`<text x="${f1(x)}" y="${r.y - 12}" font-size="10" text-anchor="middle" fill="${text}">${esc(p.code)}</text>`);
        lastAbove = x;
      } else if (!above && x - lastBelow > w) {
        out.push(`<text x="${f1(x)}" y="${r.y + 21}" font-size="10" text-anchor="middle" fill="${text}">${esc(p.code)}</text>`);
        lastBelow = x;
      }
    });
    const mean = pts.reduce((a, p) => a + p.z, 0) / pts.length;
    out.push(
      `<line x1="${f1(X(mean))}" y1="${r.y - 16}" x2="${f1(X(mean))}" y2="${r.y + 16}" stroke="${GOLD}" stroke-width="2.5"><title>mean ${sig(mean)} (n = ${pts.length})</title></line>`,
      `<text x="16" y="${r.y + 19}" font-size="10" fill="${muted}">n = ${pts.length} · mean ${sig(mean)}</text>`,
    );
  }
  // axis
  out.push(`<line x1="${left}" y1="${axisY}" x2="${right}" y2="${axisY}" stroke="${muted}" stroke-width="1"/>`);
  for (let k = minZ; k <= maxZ; k++) {
    out.push(
      `<line x1="${X(k)}" y1="${axisY}" x2="${X(k)}" y2="${axisY + 4}" stroke="${muted}"/>`,
      `<text x="${X(k)}" y="${axisY + 16}" font-size="10" text-anchor="middle" fill="${muted}">${k < 0 ? "−" + -k : k}σ</text>`,
    );
  }
  out.push(
    `<text x="${right}" y="${axisY + 32}" font-size="10" text-anchor="end" fill="${muted}">distance from the mean (the obvious paper) →  · gold tick = group mean</text>`,
    `</svg>`,
  );
  return out.join("\n");
}
