import { describe, expect, it } from "vitest";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { MIGRATIONS_FOLDER } from "@/lib/db/client";
import { encodePattern } from "@/lib/face-model";

/**
 * Migration 0051: the move to the second face model. A database as it was before (first model's
 * faces, names and answers, and the trial's faces), then the move.
 */

/** The migrations folder as it was before 0051. */
function before(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "faces-move-"));
  mkdirSync(path.join(dir, "meta"));
  for (const file of readdirSync(MIGRATIONS_FOLDER)) {
    if (file.endsWith(".sql") && Number(file.slice(0, 4)) <= 50) copyFileSync(path.join(MIGRATIONS_FOLDER, file), path.join(dir, file));
  }
  const journal = JSON.parse(readFileSync(path.join(MIGRATIONS_FOLDER, "meta", "_journal.json"), "utf8")) as { entries: { idx: number }[] };
  writeFileSync(path.join(dir, "meta", "_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.filter((entry) => entry.idx <= 50) }));
  return dir;
}

const old = (n: number) => JSON.stringify(Array.from({ length: 128 }, (_, i) => (i === n ? 1 : 0)));
const box = (x: number, w = 0.2) => JSON.stringify({ x, y: 0.1, w, h: 0.2 });
const trial = (n: number) => {
  const pattern = new Float32Array(512);
  pattern[n] = 1;
  return encodePattern(pattern);
};

describe("moving to the second face model (migration 0051)", () => {
  it("keeps the first model's faces apart, and carries every name and answer to the face at the same spot", async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const db = drizzle({ client: new PGlite() });
    await migrate(db, { migrationsFolder: before() });

    await db.execute(sql`insert into people (id, name) values ('persona1', 'Anna'), ('personb1', 'Daniel'), ('personc1', 'Karl')`);
    await db.execute(sql`insert into members (id, name, role) values ('member001', 'Ruth', 'owner')`);
    for (const id of ["photo001", "photo002", "photo003"]) {
      await db.execute(sql`insert into memories (id, kind, text, precision, approx, full_path, thumb_path) values (${id}, 'photo', '', 'none', false, ${`m/${id}/full.jpg`}, ${`m/${id}/thumb.jpg`})`);
    }
    // The first model: Anna named by hand on photo 1, Daniel named by the site on photo 1, an
    // unnamed face on photo 2 said not to be Karl, and Karl named on photo 3 where the second model found no face.
    await db.execute(sql`insert into faces (id, memory_id, box, pattern, score, person_id, named_by, auto, added_who) values
      ('oldface01', 'photo001', ${box(0.1)}::jsonb, ${old(0)}::jsonb, 0.9, 'persona1', 'member001', false, true),
      ('oldface02', 'photo001', ${box(0.6)}::jsonb, ${old(1)}::jsonb, 0.9, 'personb1', 'member001', true, false),
      ('oldface03', 'photo002', ${box(0.3)}::jsonb, ${old(2)}::jsonb, 0.8, null, null, false, null),
      ('oldface04', 'photo003', ${box(0.5)}::jsonb, ${old(3)}::jsonb, 0.8, 'personc1', 'member001', false, true)`);
    await db.execute(sql`insert into faces_not (face_id, person_id) values ('oldface03', 'personc1'), ('oldface04', 'persona1')`);
    await db.execute(sql`insert into face_scans (memory_id, faces) values ('photo001', 2), ('photo002', 1), ('photo003', 1)`);
    // The second model's trial: two faces on photo 1 (a little apart from the first model's boxes,
    // and listed the other way round), one on photo 2, and photo 3's look was cut off.
    await db.execute(sql`insert into face_trials (id, memory_id, box, points, score, pattern) values
      ('newface01', 'photo001', ${box(0.62, 0.18)}::jsonb, '[]'::jsonb, 0.95, ${trial(1)}),
      ('newface02', 'photo001', ${box(0.12, 0.19)}::jsonb, '[]'::jsonb, 0.95, ${trial(0)}),
      ('newface03', 'photo002', ${box(0.31)}::jsonb, '[]'::jsonb, 0.9, ${trial(2)}),
      ('newface04', 'photo003', ${box(0.9, 0.05)}::jsonb, '[]'::jsonb, 0.9, ${trial(3)})`);
    await db.execute(sql`insert into face_trial_scans (memory_id, faces, ms) values ('photo001', 2, 500), ('photo002', 1, 400), ('photo003', -1, null)`);

    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const rows = <T,>(result: { rows: unknown[] }) => result.rows as T[];
    const kept = rows<{ id: string; person_id: string | null }>(await db.execute(sql`select id, person_id from faces_first order by id`));
    expect(kept.map((row) => row.id)).toEqual(["oldface01", "oldface02", "oldface03", "oldface04"]);
    expect(rows<{ face_id: string }>(await db.execute(sql`select face_id from faces_not_first order by face_id`)).map((row) => row.face_id)).toEqual(["oldface03", "oldface04"]);
    expect(rows(await db.execute(sql`select memory_id from face_scans_first`))).toHaveLength(3);

    const live = rows<{ id: string; person_id: string | null; named_by: string | null; auto: boolean; added_who: boolean | null; pattern: string | null }>(
      await db.execute(sql`select id, person_id, named_by, auto, added_who, pattern from faces order by id`),
    );
    const byId = Object.fromEntries(live.map((row) => [row.id, row]));
    // Photo 1: each name went to the face at its spot, with how it was named.
    expect(byId.newface02).toMatchObject({ person_id: "persona1", named_by: "member001", auto: false, added_who: true });
    expect(byId.newface01).toMatchObject({ person_id: "personb1", auto: true, added_who: false });
    expect(byId.newface03.person_id).toBeNull();
    // Photo 3's look was cut off: its trial face didn't move, and Karl's face stays named, without a pattern.
    expect(byId.newface04).toBeUndefined();
    expect(byId.oldface04).toMatchObject({ person_id: "personc1", pattern: null });
    expect(live).toHaveLength(4);

    const answers = rows<{ face_id: string; person_id: string }>(await db.execute(sql`select face_id, person_id from faces_not order by face_id`));
    expect(answers).toEqual([
      { face_id: "newface03", person_id: "personc1" },
      { face_id: "oldface04", person_id: "persona1" },
    ]);
    const scans = rows<{ memory_id: string; ms: number | null }>(await db.execute(sql`select memory_id, ms from face_scans order by memory_id`));
    expect(scans).toEqual([
      { memory_id: "photo001", ms: 500 },
      { memory_id: "photo002", ms: 400 },
    ]);
    expect(rows(await db.execute(sql`select id from face_trials`))).toEqual([]);
    expect(rows(await db.execute(sql`select memory_id from face_trial_scans`))).toEqual([]);
  });
});
