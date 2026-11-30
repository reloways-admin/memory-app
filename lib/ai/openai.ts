import "server-only";
import OpenAI from "openai";
import { z } from "zod";
import { AiError, type GenerateInput, type GenerateResult } from "./provider";

/**
 * GPT (OpenAI), for families who prefer it. The Responses API with a JSON schema made from the
 * same zod shape the Claude side uses; the answer is checked against that shape here.
 * OPENAI_MODEL changes the model without a code change.
 */
export const OPENAI_DEFAULT_MODEL = "gpt-5.5";

export function openaiModel(): string {
  return process.env.OPENAI_MODEL || OPENAI_DEFAULT_MODEL;
}

/** Reasoning models take an effort setting; older chat models refuse it. */
function reasoningModel(model: string): boolean {
  return /^(gpt-5|gpt-6|o\d)/.test(model);
}

export async function openaiGenerate<T>(input: GenerateInput<T>): Promise<GenerateResult<T>> {
  // Reads OPENAI_API_KEY from the environment; never passed in code.
  const client = new OpenAI({ timeout: 120_000, maxRetries: 1 });
  const model = openaiModel();
  const content: OpenAI.Responses.ResponseInputContent[] = input.parts.map((part) =>
    part.type === "text"
      ? { type: "input_text" as const, text: part.text }
      : { type: "input_image" as const, image_url: `data:image/jpeg;base64,${part.jpegBase64}`, detail: "low" as const },
  );
  try {
    const response = await client.responses.create({
      model,
      instructions: input.system,
      input: [{ role: "user", content }],
      text: {
        format: { type: "json_schema", name: input.name, schema: z.toJSONSchema(input.schema) as Record<string, unknown>, strict: false },
      },
      max_output_tokens: 16000,
      ...(reasoningModel(model) ? { reasoning: { effort: input.effort } } : {}),
    });
    const refused = response.output.some(
      (item) => item.type === "message" && item.content.some((part) => part.type === "refusal"),
    );
    let value: T | null = null;
    try {
      const parsed = input.schema.safeParse(JSON.parse(response.output_text));
      if (parsed.success) value = parsed.data;
    } catch {
      value = null;
    }
    const cached = response.usage?.input_tokens_details?.cached_tokens ?? 0;
    return {
      value,
      refused,
      truncated: response.status === "incomplete",
      model: response.model ?? model,
      usage: {
        input: Math.max(0, (response.usage?.input_tokens ?? 0) - cached),
        output: response.usage?.output_tokens ?? 0,
        cacheRead: cached,
        cacheWrite: 0,
      },
    };
  } catch (error) {
    if (error instanceof OpenAI.AuthenticationError) throw new AiError("The OpenAI API key was refused.");
    if (error instanceof OpenAI.RateLimitError) throw new AiError("Too many requests. Try again in a minute.");
    if (error instanceof OpenAI.BadRequestError) throw new AiError(`API error 400: ${error.message}`);
    if (error instanceof OpenAI.APIError) throw new AiError(`API error ${error.status ?? ""}`.trim());
    throw new AiError(error instanceof Error ? error.message : "Unknown error.");
  }
}
