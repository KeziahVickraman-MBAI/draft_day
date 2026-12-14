// One entry point for every model call. Each call is written to the chatlog (essay Appendix B).
// If a live call fails, the scripted mock answer is used instead and the chat entry says so,
// so the demo never stops.
import type { z } from "zod";
import type { ChatEntry } from "./types.ts";
import type { Lane } from "./env.ts";
import { claudeEffort } from "./env.ts";
import type { LoadedPrompt } from "./prompts.ts";

export interface AskOptions<T> {
  step: string;
  lane: Lane;
  prompt: LoadedPrompt;
  schema: z.ZodType<T>;
  purpose: "ideas" | "scouts"; // ideas ≈ temperature 1.0, scouts ≈ 0.3
  mock: () => T;
  /** Small, quick jobs (e.g. dealing cards) can ask for less thinking and a smaller output cap. */
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
  /** Give up on a live call after this long (then the step fails cleanly instead of hanging the request). */
  timeoutMs?: number;
}

export interface AskResult<T> {
  data: T;
  entry: ChatEntry;
  fellBack: boolean;
}

const TEMPERATURE = { ideas: 1.0, scouts: 0.3 } as const;

export async function ask<T>(opts: AskOptions<T>): Promise<AskResult<T>> {
  const { lane, prompt, schema, purpose, step } = opts;
  const base = {
    at: new Date().toISOString(),
    step,
    lane: lane.id,
    model: lane.model,
    promptVersion: prompt.version,
    system: prompt.system,
    prompt: prompt.user,
  };

  if (lane.kind === "mock") {
    // MOCK_DELAY_MS lets me see the waiting screens locally; never set in tests or on the demo
    const delay = Number(process.env.MOCK_DELAY_MS) || 0;
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    const data = opts.mock();
    return {
      data,
      fellBack: false,
      entry: { ...base, settings: `mock (would use temperature ${TEMPERATURE[purpose]})`, response: JSON.stringify(data, null, 2), mock: true },
    };
  }

  try {
    if (lane.kind === "claude") {
      const effort = opts.effort ?? claudeEffort(purpose);
      const { data, raw } = await callClaude(lane.model, prompt, schema, effort, opts.maxTokens, opts.timeoutMs);
      return {
        data,
        fellBack: false,
        entry: { ...base, settings: `effort=${effort} (Claude rejects temperature)`, response: raw, mock: false },
      };
    }
    const temperature = TEMPERATURE[purpose];
    const { data, raw } = await callHF(lane.model, prompt, schema, temperature, opts.maxTokens, opts.timeoutMs);
    return { data, fellBack: false, entry: { ...base, settings: `temperature=${temperature}`, response: raw, mock: false } };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const data = opts.mock();
    return {
      data,
      fellBack: true,
      entry: {
        ...base,
        settings: "fallback to sample data",
        response: JSON.stringify(data, null, 2),
        mock: true,
        note: `Live call failed (${redact(msg).slice(0, 300)}); sample data used instead.`,
      },
    };
  }
}

/** Never let a key leak into the chatlog or the browser. */
export function redact(s: string): string {
  let out = s;
  for (const k of [process.env.ANTHROPIC_API_KEY, process.env.HF_TOKEN, process.env.OPENALEX_API_KEY, process.env.SEMANTIC_SCHOLAR_API_KEY]) {
    if (k && k.length > 6) out = out.split(k).join("[redacted]");
  }
  return out.replace(/sk-ant-[A-Za-z0-9_-]+/g, "[redacted]").replace(/hf_[A-Za-z0-9]{10,}/g, "[redacted]");
}

async function callClaude<T>(
  model: string,
  prompt: LoadedPrompt,
  schema: z.ZodType<T>,
  effort: "low" | "medium" | "high",
  maxTokens = 16000,
  timeoutMs = 150_000,
): Promise<{ data: T; raw: string }> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  // a hard ceiling per call (one retry inside it at most), so one slow call can't run past the route's 300 s limit
  const client = new Anthropic({ timeout: timeoutMs, maxRetries: 1 });
  const res = await client.beta.messages.parse({
    model,
    max_tokens: maxTokens,
    system: prompt.system || undefined,
    messages: [{ role: "user", content: prompt.user }],
    // On a safety decline the API re-runs the request on a fallback model inside the same call.
    // Haiku has no server-side fallback, so leave it off there (a decline then falls back to sample data).
    ...(model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"] as ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
    output_config: { format: betaZodOutputFormat(schema), effort },
  }, { signal: AbortSignal.timeout(timeoutMs) }); // the ceiling covers the retry too
  if (res.stop_reason === "refusal") throw new Error("model declined the request");
  if (res.stop_reason === "max_tokens") throw new Error("response hit max_tokens");
  const raw = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const parsed = res.parsed_output;
  if (parsed == null) throw new Error("no structured output");
  return { data: schema.parse(parsed), raw };
}

async function callHF<T>(
  model: string,
  prompt: LoadedPrompt,
  schema: z.ZodType<T>,
  temperature: number,
  maxTokens = 4000,
  timeoutMs = 120_000,
): Promise<{ data: T; raw: string }> {
  const res = await fetch("https://router.huggingface.co/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.HF_TOKEN}` },
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      messages: [
        ...(prompt.system ? [{ role: "system", content: prompt.system }] : []),
        { role: "user", content: prompt.user + "\n\nReply with the JSON only." },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HF router ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const raw = json.choices?.[0]?.message?.content ?? "";
  return { data: schema.parse(extractJson(raw)), raw };
}

/** Pull the first JSON object out of a model reply (handles ```json fences and chatter). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in reply");
  return JSON.parse(body.slice(start, end + 1));
}
