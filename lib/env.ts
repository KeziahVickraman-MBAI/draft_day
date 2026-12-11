// Which model lanes are available. Keys are read here, on the server only, and never returned.

export interface Lane {
  id: string; // "mock" | "claude:<model>" | "hf:<model>"
  kind: "mock" | "claude" | "hf";
  model: string;
}

export function hasClaude(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE);
}

export function hasHF(): boolean {
  return Boolean(process.env.HF_TOKEN);
}

/** Mock when MOCK_AI=true, or when no model key is configured at all. */
export function isMock(): boolean {
  const flag = (process.env.MOCK_AI || "").toLowerCase();
  if (flag === "true" || flag === "1") return true;
  return !hasClaude() && !hasHF();
}

export function claudeModel(): string {
  return process.env.CLAUDE_MODEL || "claude-opus-5-5";
}

export function hfModels(): string[] {
  return (process.env.HF_MODELS || "meta-llama/Llama-3.3-70B-Instruct,Qwen/Qwen2.5-72B-Instruct")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 2);
}

export function lanes(): Lane[] {
  if (isMock()) return [{ id: "mock", kind: "mock", model: "scripted sample data" }];
  const out: Lane[] = [];
  if (hasClaude()) out.push({ id: `claude:${claudeModel()}`, kind: "claude", model: claudeModel() });
  if (hasHF()) for (const m of hfModels()) out.push({ id: `hf:${m}`, kind: "hf", model: m });
  return out;
}

/** The lane used for single-voice steps (cards, proposals, scouts, plan). */
export function primaryLane(): Lane {
  return lanes()[0];
}

type Effort = "low" | "medium" | "high";
export function claudeEffort(kind: "ideas" | "scouts"): Effort {
  const v = (kind === "ideas" ? process.env.CLAUDE_EFFORT_IDEAS : process.env.CLAUDE_EFFORT_SCOUTS) || "medium";
  return (["low", "medium", "high"].includes(v) ? v : "medium") as Effort;
}

// A small, fast model for the short "deal cards" call. Set CLAUDE_MODEL_CARDS to override.
export function claudeCardsModel(): string {
  return process.env.CLAUDE_MODEL_CARDS || "claude-haiku-5-5";
}

export function embedUrl(): string {
  return process.env.EMBED_URL || "http://127.0.0.1:8787";
}

// On Vercel, EMBED_URL is injected by the `app` service binding and may carry a path
// prefix, so join with a trailing slash instead of string concatenation.
export function embedEndpoint(path: "embed" | "health"): string {
  const base = embedUrl();
  return new URL(path, base.endsWith("/") ? base : `${base}/`).toString();
}
