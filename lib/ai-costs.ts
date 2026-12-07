import { and, count, eq, gte, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { aiCalls, memories, voiceInbox } from "@/lib/db/schema";
import { perMinute } from "@/lib/ai/transcribe-price";

/**
 * What the AI cost (the admins' "AI and storage" page, components/family/AiCosts.tsx), from the
 * site's own record of every call (ai_calls: the kind of work, the model, the tokens, the price).
 * Days are UTC days, as in the providers' own consoles; prices are in dollars before VAT. The
 * providers' bills stay the true ones: this is their price list applied to what they reported.
 */

export const REPORT_DAYS = 30;

/** One kind of work with one model: what it cost and how many calls. */
export type CostLine = { kind: string; model: string; usd: number; calls: number };
/** A day (YYYY-MM-DD, UTC) and its kinds of work, most expensive first. */
export type CostDay = { day: string; usd: number; calls: number; lines: CostLine[] };
export type Provider = "anthropic" | "openai" | "other";

export type AiCostReport = {
  /** Today, YYYY-MM-DD (UTC). */
  today: string;
  /** The last REPORT_DAYS days, oldest first, days without calls included. */
  days: CostDay[];
  /** The last REPORT_DAYS days together. */
  last30: { usd: number; calls: number; lines: CostLine[] };
  /** Everything since the first call. */
  allTime: { usd: number; calls: number; since: string | null; lines: CostLine[] };
  thisMonth: number;
  lastMonth: number;
  /** Since the first call, by who bills it (separate bills). */
  byProvider: Record<Provider, number>;
  /**
   * Recordings written down before their price was recorded (2026-12-07): an estimate from the
   * average length of the recordings that have a transcript.
   */
  oldTranscripts: { calls: number; minutes: number; usd: number } | null;
};

/** Who bills a model: Claude is Anthropic's; GPT, Whisper and the transcribe models are OpenAI's. */
export function providerOf(model: string): Provider {
  if (model.startsWith("claude")) return "anthropic";
  if (/^(gpt|o\d|whisper)/.test(model)) return "openai";
  return "other";
}

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const round = (usd: number) => Math.round(usd * 10_000) / 10_000;
const byCost = (a: CostLine, b: CostLine) => b.usd - a.usd || b.calls - a.calls;

/** The days from `from` to `to` (YYYY-MM-DD, UTC), both included. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let at = Date.parse(`${from}T00:00:00Z`); at <= Date.parse(`${to}T00:00:00Z`); at += 86_400_000) out.push(dayOf(new Date(at)));
  return out;
}

/** Lines of the same kind and model added together, most expensive first. */
export function mergeLines(lines: CostLine[]): CostLine[] {
  const merged = new Map<string, CostLine>();
  for (const line of lines) {
    const key = `${line.kind}\u0000${line.model}`;
    const kept = merged.get(key);
    if (kept) {
      kept.usd = round(kept.usd + line.usd);
      kept.calls += line.calls;
    } else merged.set(key, { ...line });
  }
  return [...merged.values()].sort(byCost);
}

export async function aiCostReport(db: Db, now = new Date()): Promise<AiCostReport> {
  const today = dayOf(now);
  const first = dayOf(new Date(Date.parse(`${today}T00:00:00Z`) - (REPORT_DAYS - 1) * 86_400_000));
  const month = today.slice(0, 7);
  const monthStart = new Date(`${month}-01T00:00:00Z`);
  const lastMonthStart = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() - 1, 1));
  const utcDay = sql<string>`to_char(${aiCalls.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const usd = sql<number>`coalesce(sum(${aiCalls.costUsd}), 0)`;

  const [recent, all, [since], months, oldCalls, voiced, waiting] = await Promise.all([
    db
      .select({ day: utcDay, kind: aiCalls.kind, model: aiCalls.model, usd, calls: count() })
      .from(aiCalls)
      .where(gte(aiCalls.createdAt, new Date(`${first}T00:00:00Z`)))
      .groupBy(utcDay, aiCalls.kind, aiCalls.model),
    db.select({ kind: aiCalls.kind, model: aiCalls.model, usd, calls: count() }).from(aiCalls).groupBy(aiCalls.kind, aiCalls.model),
    db.select({ at: sql<Date | string | null>`min(${aiCalls.createdAt})` }).from(aiCalls),
    db
      .select({ thisMonth: sql<number>`coalesce(sum(${aiCalls.costUsd}) filter (where ${aiCalls.createdAt} >= ${monthStart.toISOString()}::timestamptz), 0)`, lastMonth: usd })
      .from(aiCalls)
      .where(gte(aiCalls.createdAt, lastMonthStart)),
    db
      .select({ model: aiCalls.model, calls: count() })
      .from(aiCalls)
      .where(and(eq(aiCalls.kind, "transcribe"), eq(aiCalls.costUsd, 0)))
      .groupBy(aiCalls.model),
    db
      .select({ seconds: sql<number>`coalesce(sum(${memories.duration}), 0)`, n: count() })
      .from(memories)
      .where(and(isNotNull(memories.transcript), isNotNull(memories.duration))),
    db
      .select({ seconds: sql<number>`coalesce(sum(${voiceInbox.duration}), 0)`, n: count() })
      .from(voiceInbox)
      .where(and(isNotNull(voiceInbox.transcript), isNotNull(voiceInbox.duration))),
  ]);

  const line = (row: { kind: string; model: string; usd: number | string; calls: number | string }): CostLine => ({
    kind: row.kind,
    model: row.model,
    usd: round(Number(row.usd)),
    calls: Number(row.calls),
  });

  const perDay = new Map<string, CostLine[]>();
  for (const row of recent) perDay.set(row.day, [...(perDay.get(row.day) ?? []), line(row)]);
  const days = daysBetween(first, today).map((day) => {
    const lines = mergeLines(perDay.get(day) ?? []);
    return { day, lines, usd: round(lines.reduce((sum, l) => sum + l.usd, 0)), calls: lines.reduce((sum, l) => sum + l.calls, 0) };
  });

  const allLines = mergeLines(all.map(line));
  const byProvider: Record<Provider, number> = { anthropic: 0, openai: 0, other: 0 };
  for (const l of allLines) byProvider[providerOf(l.model)] = round(byProvider[providerOf(l.model)] + l.usd);

  // Older transcriptions: their number, times the average length of a recording with a transcript.
  const recorded = Number(voiced[0]?.n ?? 0) + Number(waiting[0]?.n ?? 0);
  const seconds = Number(voiced[0]?.seconds ?? 0) + Number(waiting[0]?.seconds ?? 0);
  const average = recorded > 0 ? seconds / recorded / 60 : 0;
  const old = { calls: 0, minutes: 0, usd: 0 };
  for (const row of oldCalls) {
    const calls = Number(row.calls);
    old.calls += calls;
    old.minutes += calls * average;
    old.usd = round(old.usd + calls * average * perMinute(row.model));
  }
  const oldTranscripts = old.calls > 0 ? old : null;

  const recentLines = mergeLines(days.flatMap((day) => day.lines));
  const sinceAt = since?.at ? new Date(since.at) : null;
  return {
    today,
    days,
    last30: { usd: round(recentLines.reduce((sum, l) => sum + l.usd, 0)), calls: recentLines.reduce((sum, l) => sum + l.calls, 0), lines: recentLines },
    allTime: {
      usd: round(allLines.reduce((sum, l) => sum + l.usd, 0)),
      calls: allLines.reduce((sum, l) => sum + l.calls, 0),
      since: sinceAt ? dayOf(sinceAt) : null,
      lines: allLines,
    },
    thisMonth: round(Number(months[0]?.thisMonth ?? 0)),
    lastMonth: round(Number(months[0]?.lastMonth ?? 0) - Number(months[0]?.thisMonth ?? 0)),
    byProvider,
    oldTranscripts,
  };
}
