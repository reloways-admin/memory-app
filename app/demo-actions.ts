"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { endSession, startSession } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { DEMO_ROLES, isDemo } from "@/lib/demo";
import { demoReady } from "@/lib/demo-reset";

/**
 * The demo's door (app/demo): the visitor comes in as the demo member of the role they chose
 * (lib/demo.ts), on this device. Only in demo mode; anywhere else there is no such door.
 */
export async function enterDemo(role: unknown): Promise<void> {
  if (!isDemo()) redirect("/");
  const parsed = z.enum(["admin", "family", "selection"]).safeParse(role);
  if (!parsed.success) redirect("/demo");
  const db = await getDb();
  await demoReady(db);
  await endSession();
  await startSession(db, DEMO_ROLES[parsed.data], (await headers()).get("user-agent"));
  redirect("/");
}
