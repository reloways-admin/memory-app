import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AiError, type GenerateInput, type GenerateResult } from "./provider";

/**
 * Claude (Anthropic). Structured answers through the SDK's parse helper; server-side fallbacks:
 * if the model declines, the API retries on a fallback model inside the same call.
 * CLAUDE_MODEL changes the model without a code change.
 */
export const CLAUDE_DEFAULT_MODEL = "claude-opus-5-5";

export function claudeModel(): string {
  return process.env.CLAUDE_MODEL || CLAUDE_DEFAULT_MODEL;
}

/**
 * For the everyday, many-at-once work (GenerateInput.light): translations and the words for each
 * photo. Half the price of the main model; chosen on 2026-12-07 after two top-ups in one day.
 * CLAUDE_LIGHT_MODEL changes it without a code change.
 */
export const CLAUDE_LIGHT_DEFAULT = "claude-sonnet-5-5";

export function claudeLightModel(): string {
  return process.env.CLAUDE_LIGHT_MODEL || CLAUDE_LIGHT_DEFAULT;
}

export async function claudeGenerate<T>(input: GenerateInput<T>): Promise<GenerateResult<T>> {
  // Reads ANTHROPIC_API_KEY from the environment; never passed in code.
  const client = new Anthropic({ timeout: 120_000, maxRetries: 1 });
  const model = input.light ? claudeLightModel() : claudeModel();
  const content: Anthropic.Beta.BetaContentBlockParam[] = input.parts.map((part) =>
    part.type === "text"
      ? { type: "text" as const, text: part.text }
      : { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: part.jpegBase64 } },
  );
  try {
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: input.cacheSystem
        ? [{ type: "text", text: input.system, cache_control: { type: "ephemeral" } }]
        : input.system,
      messages: [{ role: "user", content }],
      output_config: { effort: input.effort, format: betaZodOutputFormat(input.schema) },
    });
    return {
      value: (response.parsed_output as T | null) ?? null,
      refused: response.stop_reason === "refusal",
      truncated: response.stop_reason === "max_tokens",
      model: response.model ?? model,
      usage: {
        input: response.usage.input_tokens,
        output: response.usage.output_tokens,
        cacheRead: response.usage.cache_read_input_tokens ?? 0,
        cacheWrite: response.usage.cache_creation_input_tokens ?? 0,
      },
    };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new AiError("The Anthropic API key was refused.");
    if (error instanceof Anthropic.RateLimitError) throw new AiError("Too many requests. Try again in a minute.");
    if (error instanceof Anthropic.BadRequestError) throw new AiError(`API error 400: ${error.message}`);
    if (error instanceof Anthropic.APIError) throw new AiError(`API error ${error.status ?? ""}`.trim());
    throw new AiError(error instanceof Error ? error.message : "Unknown error.");
  }
}
