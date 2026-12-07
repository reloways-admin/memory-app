import type { z } from "zod";
import { isPublicDemo } from "@/lib/demo";

/**
 * The AI is optional and the family picks who runs it: Claude (Anthropic) or GPT (OpenAI),
 * each with the family's own key (ANTHROPIC_API_KEY, OPENAI_API_KEY). Every task in
 * lib/ai/index.ts asks for one structured answer through `generate`, the same way for both.
 */
export type Provider = "claude" | "openai";

export const PROVIDER_NAME: Record<Provider, string> = { claude: "Claude (Anthropic)", openai: "GPT (OpenAI)" };

export class AiError extends Error {}

export type Part = { type: "text"; text: string } | { type: "image"; jpegBase64: string };

export type GenerateInput<T> = {
  /** A short name for the answer's shape (letters, digits, _ and -). */
  name: string;
  system: string;
  /** Instructions that stay the same across calls (Ask's memories): kept in the provider's cache. */
  cacheSystem?: boolean;
  parts: Part[];
  schema: z.ZodType<T>;
  effort: "low" | "medium";
  /**
   * The everyday, many-at-once work (translations, the words for each photo): on Claude, a lighter
   * model at half the price (lib/ai/claude.ts: claudeLightModel). The rest keeps the main model.
   */
  light?: boolean;
};

export type GenerateResult<T> = {
  value: T | null;
  refused: boolean;
  truncated: boolean;
  model: string;
  /** Tokens: fresh input, output, input read from the cache, input written to the cache. */
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
};

/** The providers whose key is set, Claude first. */
export function availableProviders(env: Record<string, string | undefined> = process.env): Provider[] {
  const out: Provider[] = [];
  if (env.ANTHROPIC_API_KEY) out.push("claude");
  if (env.OPENAI_API_KEY) out.push("openai");
  return out;
}

export function aiEnabled(): boolean {
  return availableProviders().length > 0 || demoAi();
}

/** The public demo (lib/demo.ts): prepared answers instead of a provider (lib/ai/demo.ts). */
export function demoAi(): boolean {
  return isPublicDemo();
}

/** MEMORY_AI=fake (on your own computer only): made-up answers instead of a provider, to try the screens. */
export function fakeAi(): boolean {
  return process.env.MEMORY_AI === "fake" && !process.env.VERCEL;
}

/** The family's choice when its key is set; otherwise the first provider that has a key. */
export function pickProvider(choice: string | null | undefined, available: Provider[] = availableProviders()): Provider | null {
  if ((choice === "claude" || choice === "openai") && available.includes(choice)) return choice;
  return available[0] ?? null;
}
