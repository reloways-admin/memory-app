import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_VERSION, compareVersions, newerReleases, notesIn, updateWay } from "@/lib/updates";

const release = (version: string, en = [`v${version}`]) => ({ version, date: "2026-12-01", notes: { en } });

describe("compareVersions", () => {
  it("compares part by part, as numbers", () => {
    expect(compareVersions("0.10.0", "0.9.9")).toBe(1);
    expect(compareVersions("1.2.3", "1.2.3")).toBe(0);
    expect(compareVersions("1.2.3", "1.3.0")).toBe(-1);
  });
});

describe("newerReleases", () => {
  it("keeps only newer versions, newest first", () => {
    const list = { versions: [release("0.2.0"), release("0.4.0"), release("0.3.0"), release("0.1.0")] };
    expect(newerReleases(list, "0.2.0").map((entry) => entry.version)).toEqual(["0.4.0", "0.3.0"]);
  });
  it("takes a bare list too, and skips entries that aren't releases", () => {
    const list = [release("1.0.0"), { version: "next", notes: {} }, "junk", null];
    expect(newerReleases(list, "0.2.0").map((entry) => entry.version)).toEqual(["1.0.0"]);
  });
  it("gives nothing for a file that isn't a release list", () => {
    expect(newerReleases({ hello: 1 }, "0.1.0")).toEqual([]);
    expect(newerReleases("<html>", "0.1.0")).toEqual([]);
  });
});

describe("notesIn", () => {
  it("uses the reader's language, else English", () => {
    const entry = { version: "1.0.0", date: "", notes: { he: ["חדש"], en: ["new"] } };
    expect(notesIn(entry, "he")).toEqual(["חדש"]);
    expect(notesIn(entry, "de")).toEqual(["new"]);
  });
});

describe("updateWay", () => {
  it("points a GitHub copy on Vercel to its own page, for Sync fork", () => {
    expect(updateWay({ VERCEL_GIT_PROVIDER: "github", VERCEL_GIT_REPO_OWNER: "family", VERCEL_GIT_REPO_SLUG: "memory-app" })).toEqual({
      kind: "fork",
      url: "https://github.com/family/memory-app",
    });
  });
  it("knows the original, in any letter case", () => {
    expect(updateWay({ VERCEL_GIT_PROVIDER: "github", VERCEL_GIT_REPO_OWNER: "Reloways-Admin", VERCEL_GIT_REPO_SLUG: "Memory-App" })).toEqual({ kind: "source" });
  });
  it("follows UPDATES_FROM when it names another copy", () => {
    const env = { VERCEL_GIT_PROVIDER: "github", VERCEL_GIT_REPO_OWNER: "us", VERCEL_GIT_REPO_SLUG: "app", UPDATES_FROM: "us/app" };
    expect(updateWay(env)).toEqual({ kind: "source" });
    expect(updateWay({ UPDATES_FROM: "not a repo; rm -rf" })).toEqual({ kind: "git", command: "git pull https://github.com/reloways-admin/memory-app main" });
  });
  it("gives a git command anywhere else", () => {
    expect(updateWay({})).toEqual({ kind: "git", command: "git pull https://github.com/reloways-admin/memory-app main" });
  });
});

describe("updates.json", () => {
  const file = JSON.parse(readFileSync(path.join(process.cwd(), "updates.json"), "utf8"));
  it("lists this version first, with every entry valid and in all three languages", () => {
    expect(file.versions[0].version).toBe(APP_VERSION);
    expect(newerReleases(file, "0.0.0")).toHaveLength(file.versions.length);
    for (const entry of file.versions) {
      for (const lang of ["he", "de", "en"]) expect(entry.notes[lang]?.length).toBeGreaterThan(0);
    }
  });
});
