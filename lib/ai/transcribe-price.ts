/**
 * What OpenAI charges for writing down a recording, from its price list
 * (developers.openai.com/api/docs/pricing, "Transcription", read 2026-12-07). gpt-4o-transcribe and
 * its mini are billed by tokens (audio in, text out); the others by the minute. The per-minute
 * figures are also what an older transcription is estimated at, when its cost was not recorded.
 */
const BY_TOKENS: Record<string, { input: number; output: number }> = {
  // Dollars per million tokens.
  "gpt-4o-transcribe": { input: 2.5, output: 10 },
  "gpt-4o-mini-transcribe": { input: 1.25, output: 5 },
};

const BY_MINUTE: Record<string, number> = {
  "gpt-4o-transcribe": 0.006,
  "gpt-4o-mini-transcribe": 0.003,
  "gpt-transcribe": 0.0045,
  "whisper-1": 0.006,
};

/** The usage OpenAI sends back with a transcription: tokens, or the recording's length. */
export type TranscribeUsage =
  | { type: "tokens"; input_tokens: number; output_tokens: number }
  | { type: "duration"; seconds: number };

const known = <T,>(table: Record<string, T>, model: string): T | undefined =>
  table[model] ?? Object.entries(table).find(([name]) => model.startsWith(name))?.[1];

/** Dollars per minute of recording (an estimate for models billed by tokens). */
export function perMinute(model: string): number {
  return known(BY_MINUTE, model) ?? BY_MINUTE["gpt-4o-transcribe"];
}

/** The cost of one transcription, in dollars; 0 when OpenAI sent no usage. */
export function transcriptionCost(model: string, usage: TranscribeUsage | null | undefined): number {
  if (!usage) return 0;
  if (usage.type === "duration") return (Math.max(0, usage.seconds) / 60) * perMinute(model);
  const price = known(BY_TOKENS, model) ?? BY_TOKENS["gpt-4o-transcribe"];
  return (Math.max(0, usage.input_tokens) * price.input + Math.max(0, usage.output_tokens) * price.output) / 1_000_000;
}
