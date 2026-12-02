import { describe, expect, it } from "vitest";
import { downloadName } from "@/lib/download-name";

const base = { id: "abc123", title: null, precision: "none" as const, year: null, month: null, day: null, fullPath: "m/abc123/full.jpg" };

describe("downloadName", () => {
  it("starts with the date as far as it is known, then the title", () => {
    expect(downloadName({ ...base, title: "Am Meer", precision: "day", year: 2024, month: 5, day: 9 })).toBe("2024-05-09 Am Meer.jpg");
    expect(downloadName({ ...base, title: "Am Meer", precision: "month", year: 2024, month: 5 })).toBe("2024-05 Am Meer.jpg");
    expect(downloadName({ ...base, title: "Am Meer", precision: "year", year: 2024 })).toBe("2024 Am Meer.jpg");
  });

  it("turns characters a file name cannot hold into spaces, and keeps Hebrew", () => {
    expect(downloadName({ ...base, title: 'Ein Kalender – „Sommer“ / 2: "Sonne"?' })).toBe("Ein Kalender – „Sommer“ 2 Sonne.jpg");
    expect(downloadName({ ...base, title: "בים, עם בלו" })).toBe("בים, עם בלו.jpg");
  });

  it("falls back to the id, and keeps the stored file's kind", () => {
    expect(downloadName(base)).toBe("abc123.jpg");
    expect(downloadName({ ...base, fullPath: "m/abc123/full.webp" })).toBe("abc123.webp");
    expect(downloadName({ ...base, fullPath: null })).toBe("abc123.jpg");
  });

  it("is never too long", () => {
    expect(downloadName({ ...base, title: "x".repeat(300) }).length).toBeLessThanOrEqual(94);
  });
});
