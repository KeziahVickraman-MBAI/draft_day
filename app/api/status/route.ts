import { embedHealth, embedProbe } from "@/lib/embed.ts";
import { hasClaude, hasHF, isMock, lanes } from "@/lib/env.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Reports which lanes are on. Never returns key values.
export async function GET(req: Request) {
  // /api/status?probe=1 waits longer, to catch a service that is still starting up
  const probe = new URL(req.url).searchParams.get("probe") === "1";
  const embed = await embedHealth(fetch, probe ? 25_000 : 1500);
  const embedTest = probe && embed.up ? await embedProbe() : undefined;
  return Response.json({
    mode: isMock() ? "mock" : "live",
    lanes: lanes().map((l) => l.id),
    keys: { anthropic: hasClaude(), hf: hasHF() },
    embeddings: embed,
    ...(embedTest ? { embedTest } : {}),
    openalexMailto: Boolean(process.env.OPENALEX_MAILTO),
  });
}
