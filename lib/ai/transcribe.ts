import "server-only";
import type { Db } from "@/lib/db/client";
import { aiCalls } from "@/lib/db/schema";
import { readMedia } from "@/lib/storage";
import { demoAi, AiError, fakeAi } from "./provider";
import { transcriptionCost, type TranscribeUsage } from "./transcribe-price";

/**
 * Writing down what is said in a recording: OpenAI's speech-to-text with the family's own
 * OPENAI_API_KEY (Claude takes no sound). Only when someone presses the button; the transcript
 * is shown as written down by the AI and can be corrected. OPENAI_TRANSCRIBE_MODEL changes the
 * model without a code change.
 */
export const TRANSCRIBE_DEFAULT_MODEL = "gpt-4o-transcribe";

/** OpenAI takes files up to 25 MB. */
const MAX_BYTES = 25 * 1024 * 1024;


export function transcriptionAvailable(): boolean {
  return fakeAi() || demoAi() || !!process.env.OPENAI_API_KEY;
}

async function bytesOf(path: string): Promise<Buffer | null> {
  const media = await readMedia(path);
  if (!media || media === "unsatisfiable") return null;
  if (Buffer.isBuffer(media.body)) return media.body;
  return Buffer.from(await new Response(media.body as ReadableStream).arrayBuffer());
}

/** What is said in the stored recording at `path`, or an AiError saying why not. */
export async function transcribe(db: Db, path: string, memberId: string | null): Promise<string> {
  if (!transcriptionAvailable()) throw new AiError("Transcription is not connected.");
  // The public demo: the recording's prepared words (demo/content.ts), never a provider (lib/ai/demo.ts).
  if (demoAi()) {
    const { DEMO } = await import("@/demo/content");
    const id = path.split("/")[1];
    return (DEMO.memories as { id: string; transcript?: string }[]).find((memory) => memory.id === id)?.transcript ?? "";
  }
  if (fakeAi()) return "(Demo) Here the words said in the recording appear, written down by the AI.";
  const body = await bytesOf(path);
  if (!body) throw new AiError("The recording could not be read.");
  if (body.byteLength > MAX_BYTES) throw new AiError("The recording is too long to write down.");
  const { default: OpenAI, toFile } = await import("openai");
  // Reads OPENAI_API_KEY from the environment; never passed in code.
  const client = new OpenAI({ timeout: 180_000, maxRetries: 1 });
  const model = process.env.OPENAI_TRANSCRIBE_MODEL || TRANSCRIBE_DEFAULT_MODEL;
  const name = path.split("/").pop() ?? "audio.ogg";
  const result = await client.audio.transcriptions.create({ file: await toFile(body, name), model });
  // What OpenAI says it billed (tokens, or the length), priced as in lib/ai/transcribe-price.ts.
  const usage = (result as { usage?: TranscribeUsage }).usage ?? null;
  await db.insert(aiCalls).values({
    kind: "transcribe",
    model,
    inputTokens: usage?.type === "tokens" ? usage.input_tokens : 0,
    outputTokens: usage?.type === "tokens" ? usage.output_tokens : 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costUsd: transcriptionCost(model, usage),
    ok: true,
    memberId,
  });
  return (result.text ?? "").trim();
}
