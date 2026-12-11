// Guard for non-negotiable 2: model text must not pass off a citation as real.
// Any author-year or DOI pattern in model-written text is split out and labelled "unverified".

export interface Segment {
  text: string;
  unverified: boolean;
}

const PATTERNS = [
  /\b[A-Z][A-Za-z'’-]+ et al\.?,? \(?(?:19|20)\d{2}[a-z]?\)?/g, // Smith et al. (2002)
  /\b[A-Z][A-Za-z'’-]+,? (?:and|&) [A-Z][A-Za-z'’-]+,? \(?(?:19|20)\d{2}[a-z]?\)?/g, // Chiappori and Levitt 2002
  /\b[A-Z][a-z][A-Za-z'’-]+ \((?:19|20)\d{2}[a-z]?\)/g, // Palacios-Huerta (2003)
  /\([A-Z][A-Za-z'’-]+(?: et al\.)?, (?:19|20)\d{2}[a-z]?\)/g, // (Gentner, 1983)
  /\b(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{4,9}\/[^\s"<>]+/gi, // DOIs
  /\barXiv:\s?\d{4}\.\d{4,5}/gi,
];

export function flagUnverified(text: string): Segment[] {
  const hits: { start: number; end: number }[] = [];
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) hits.push({ start: m.index, end: m.index + m[0].length });
  }
  if (!hits.length) return [{ text, unverified: false }];
  hits.sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const h of hits) {
    const last = merged[merged.length - 1];
    if (last && h.start <= last.end) last.end = Math.max(last.end, h.end);
    else merged.push({ ...h });
  }
  const out: Segment[] = [];
  let pos = 0;
  for (const h of merged) {
    if (h.start > pos) out.push({ text: text.slice(pos, h.start), unverified: false });
    out.push({ text: text.slice(h.start, h.end), unverified: true });
    pos = h.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), unverified: false });
  return out;
}

export function hasUnverified(text: string): boolean {
  return flagUnverified(text).some((s) => s.unverified);
}
