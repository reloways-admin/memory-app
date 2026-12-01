import { describe, expect, it } from "vitest";
import { sortedDate } from "@/lib/import/sorted-date";

const camera = { date: "2026-11-29", approx: false, dateSource: "camera" };

describe("the date a waiting photo keeps after the AI's look", () => {
  it("keeps a camera date for an ordinary photo, and dates an undated one around the AI's year", () => {
    expect(sortedDate(camera, { reprint: false, estimatedYear: 1990 })).toEqual({ ...camera, reprint: false });
    expect(sortedDate({ date: null, approx: false, dateSource: null }, { reprint: false, estimatedYear: 1990 })).toEqual({
      date: "1990",
      approx: true,
      dateSource: "ai",
      reprint: false,
    });
  });

  it("drops the day a print was photographed again, for the AI's year of the picture inside or none", () => {
    expect(sortedDate(camera, { reprint: true, estimatedYear: 2015 })).toEqual({ date: "2015", approx: true, dateSource: "ai", reprint: true });
    expect(sortedDate(camera, { reprint: true, estimatedYear: null })).toEqual({ date: null, approx: false, dateSource: null, reprint: true });
  });

  it("never replaces a date the person set, or one from a chat", () => {
    const own = { date: "2015-07", approx: false, dateSource: "person" };
    expect(sortedDate(own, { reprint: true, estimatedYear: 2010 })).toEqual({ ...own, reprint: false });
    const chat = { date: "2019-03-02", approx: false, dateSource: "chat" };
    expect(sortedDate(chat, { reprint: true, estimatedYear: 2010 })).toEqual({ ...chat, reprint: false });
  });

  it("leaves everything as it was when the AI said nothing", () => {
    expect(sortedDate(camera, undefined)).toEqual({ ...camera, reprint: false });
  });
});
