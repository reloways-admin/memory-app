import { beforeAll, describe, expect, it } from "vitest";
import { openLocalDb, type Db } from "@/lib/db/client";
import { aiCalls, members, memories } from "@/lib/db/schema";
import { aiCostReport, daysBetween, mergeLines, providerOf, REPORT_DAYS } from "@/lib/ai-costs";
import { perMinute, transcriptionCost } from "@/lib/ai/transcribe-price";
import { money, shortModel } from "@/components/AiCosts";

/** The AI cost report (lib/ai-costs.ts) and the price of a transcription (lib/ai/transcribe-price.ts). */

describe("the price of writing down a recording", () => {
  it("follows OpenAI's tokens, or the length", () => {
    expect(transcriptionCost("gpt-4o-transcribe", { type: "tokens", input_tokens: 1_000_000, output_tokens: 100_000 })).toBeCloseTo(3.5);
    expect(transcriptionCost("whisper-1", { type: "duration", seconds: 120 })).toBeCloseTo(0.012);
    expect(transcriptionCost("gpt-4o-transcribe", null)).toBe(0);
    expect(perMinute("gpt-4o-mini-transcribe")).toBe(0.003);
    expect(perMinute("something-new")).toBe(0.006);
  });
});

describe("how it reads", () => {
  it("writes dollars as on a bill, and models by their short names", () => {
    expect(money(0)).toBe("$0");
    expect(money(0.004)).toBe("<$0.01");
    expect(money(1234.5)).toBe("$1,234.50");
    expect(shortModel("claude-opus-5-5")).toBe("Opus 5.5");
    expect(shortModel("claude-sonnet-5-5")).toBe("Sonnet 5.5");
    expect(shortModel("gpt-4o-transcribe")).toBe("OpenAI");
  });
});

describe("the parts of the report", () => {
  it("knows who bills each model", () => {
    expect(providerOf("claude-opus-5-5")).toBe("anthropic");
    expect(providerOf("gpt-4o-transcribe")).toBe("openai");
    expect(providerOf("gpt-5.5")).toBe("openai");
    expect(providerOf("fake")).toBe("other");
  });

  it("counts days across a month's end", () => {
    expect(daysBetween("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  });

  it("adds up the same work, most expensive first", () => {
    const merged = mergeLines([
      { kind: "translate", model: "claude-sonnet-5-5", usd: 0.5, calls: 2 },
      { kind: "calm", model: "claude-opus-5-5", usd: 0.75, calls: 1 },
      { kind: "translate", model: "claude-sonnet-5-5", usd: 0.5, calls: 3 },
    ]);
    expect(merged).toEqual([
      { kind: "translate", model: "claude-sonnet-5-5", usd: 1, calls: 5 },
      { kind: "calm", model: "claude-opus-5-5", usd: 0.75, calls: 1 },
    ]);
  });
});

describe("the report", () => {
  let db: Db;
  const now = new Date(Date.UTC(2026, 11, 7, 15, 0));
  const on = (month: number, day: number, hour = 10) => new Date(Date.UTC(2026, month, day, hour));
  beforeAll(async () => {
    db = await openLocalDb();
    await db.insert(members).values({ id: "costadmin1", name: "Lena", role: "owner" });
    await db.insert(aiCalls).values([
      { kind: "translate", model: "claude-opus-5-5", costUsd: 2, createdAt: on(11, 7, 9) },
      { kind: "translate", model: "claude-opus-5-5", costUsd: 3, createdAt: on(11, 7, 23) },
      { kind: "photo_suggestions", model: "claude-opus-5-5", costUsd: 1.5, createdAt: on(11, 7) },
      { kind: "chat_photos", model: "claude-opus-5-5", costUsd: 4, createdAt: on(11, 2) },
      { kind: "date_guess", model: "claude-opus-5-5", costUsd: 1, createdAt: on(10, 20) },
      // Before the 30 days: in all time and in last month, not in the days.
      { kind: "names", model: "claude-opus-5-5", costUsd: 0.5, createdAt: on(10, 1) },
      // Older transcriptions, with no price recorded, and a newer one with its price.
      { kind: "transcribe", model: "gpt-4o-transcribe", costUsd: 0, createdAt: on(11, 2) },
      { kind: "transcribe", model: "gpt-4o-transcribe", costUsd: 0, createdAt: on(11, 2) },
      { kind: "transcribe", model: "gpt-4o-transcribe", costUsd: 0.02, createdAt: on(11, 7) },
    ]);
    // Two recordings with what was said, 2 and 4 minutes: 3 minutes on average.
    await db.insert(memories).values([
      { id: "costvoice1", kind: "audio", authorId: "costadmin1", transcript: "Hallo", duration: 120 },
      { id: "costvoice2", kind: "audio", authorId: "costadmin1", transcript: "Tschüss", duration: 240 },
    ]);
  });

  it("has every one of the last days, with what was done on each", async () => {
    const report = await aiCostReport(db, now);
    expect(report.today).toBe("2026-12-07");
    expect(report.days).toHaveLength(REPORT_DAYS);
    expect(report.days[0].day).toBe("2026-11-08");
    const today = report.days.at(-1)!;
    expect(today.usd).toBeCloseTo(6.52);
    expect(today.calls).toBe(4);
    expect(today.lines[0]).toEqual({ kind: "translate", model: "claude-opus-5-5", usd: 5, calls: 2 });
    expect(report.days.find((day) => day.day === "2026-12-03")).toEqual({ day: "2026-12-03", usd: 0, calls: 0, lines: [] });
  });

  it("adds up the months, all time and each bill", async () => {
    const report = await aiCostReport(db, now);
    expect(report.thisMonth).toBeCloseTo(10.52);
    expect(report.last30.usd).toBeCloseTo(11.52);
    expect(report.last30.lines[0]).toEqual({ kind: "translate", model: "claude-opus-5-5", usd: 5, calls: 2 });
    expect(report.lastMonth).toBeCloseTo(1.5);
    expect(report.allTime.usd).toBeCloseTo(12.02);
    expect(report.allTime.calls).toBe(9);
    expect(report.allTime.since).toBe("2026-11-01");
    expect(report.byProvider.anthropic).toBeCloseTo(12);
    expect(report.byProvider.openai).toBeCloseTo(0.02);
  });

  it("estimates the older transcriptions from the recordings' length", async () => {
    const report = await aiCostReport(db, now);
    expect(report.oldTranscripts?.calls).toBe(2);
    expect(report.oldTranscripts?.minutes).toBeCloseTo(6);
    expect(report.oldTranscripts?.usd).toBeCloseTo(0.036);
  });
});
