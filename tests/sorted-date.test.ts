import { describe, expect, it } from "vitest";
import { keptInsideYear, sortedDate } from "@/lib/import/sorted-date";

const camera = { date: "2026-11-29", approx: false, dateSource: "camera" };

describe("the date a waiting photo keeps after the AI's look", () => {
  it("keeps a camera date for an ordinary photo, and dates an undated one around the AI's year", () => {
    expect(sortedDate(camera, { reprint: false, estimatedYear: 1990 })).toEqual({ ...camera, reprint: false, insideYear: null });
    expect(sortedDate({ date: null, approx: false, dateSource: null }, { reprint: false, estimatedYear: 1990 })).toEqual({
      date: "1990",
      approx: true,
      dateSource: "ai",
      reprint: false,
      insideYear: null,
    });
  });

  it("keeps the day a print was photographed, and only asks about the AI's other year", () => {
    expect(sortedDate(camera, { reprint: true, estimatedYear: 2015 })).toEqual({ ...camera, reprint: true, insideYear: 2015 });
    expect(sortedDate(camera, { reprint: true, estimatedYear: 2026 })).toEqual({ ...camera, reprint: true, insideYear: null });
    expect(sortedDate(camera, { reprint: true, estimatedYear: null })).toEqual({ ...camera, reprint: true, insideYear: null });
  });

  it("dates a print without any date around the AI's year, with nothing to ask", () => {
    expect(sortedDate({ date: null, approx: false, dateSource: null }, { reprint: true, estimatedYear: 2015 })).toEqual({
      date: "2015",
      approx: true,
      dateSource: "ai",
      reprint: true,
      insideYear: null,
    });
  });

  it("never replaces a date the person set, or one from a chat", () => {
    const own = { date: "2015-07", approx: false, dateSource: "person" };
    expect(sortedDate(own, { reprint: true, estimatedYear: 2010 })).toEqual({ ...own, reprint: false, insideYear: null });
    const chat = { date: "2019-03-02", approx: false, dateSource: "chat" };
    expect(sortedDate(chat, { reprint: true, estimatedYear: 2010 })).toEqual({ ...chat, reprint: false, insideYear: null });
  });

  it("leaves everything as it was when the AI said nothing", () => {
    expect(sortedDate(camera, undefined)).toEqual({ ...camera, reprint: false, insideYear: null });
  });
});

describe("the AI's year an old photo keeps once it goes in", () => {
  it("is the year beside its camera day, or the year it came with", () => {
    expect(keptInsideYear({ reprint: true, insideYear: 1968, dateSource: "camera" }, 2026)).toBe(1968);
    expect(keptInsideYear({ reprint: true, insideYear: null, dateSource: "ai" }, 1999)).toBe(1999);
  });

  it("is none once someone gave the date, or for any other photo", () => {
    expect(keptInsideYear({ reprint: true, insideYear: null, dateSource: "person" }, 1999)).toBeNull();
    expect(keptInsideYear({ reprint: true, insideYear: null, dateSource: "camera" }, 2026)).toBeNull();
    expect(keptInsideYear({ reprint: false, insideYear: null, dateSource: "ai" }, 1999)).toBeNull();
  });
});
