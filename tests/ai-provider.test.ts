import { describe, expect, it } from "vitest";
import { availableProviders, pickProvider } from "@/lib/ai/provider";

describe("the AI provider", () => {
  it("offers only the providers whose key is set, Claude first", () => {
    expect(availableProviders({})).toEqual([]);
    expect(availableProviders({ OPENAI_API_KEY: "x" })).toEqual(["openai"]);
    expect(availableProviders({ ANTHROPIC_API_KEY: "x", OPENAI_API_KEY: "y" })).toEqual(["claude", "openai"]);
  });
  it("follows the family's choice when its key is set, else the first one", () => {
    expect(pickProvider("openai", ["claude", "openai"])).toBe("openai");
    expect(pickProvider("openai", ["claude"])).toBe("claude");
    expect(pickProvider(null, ["openai"])).toBe("openai");
    expect(pickProvider("claude", [])).toBeNull();
  });
});
