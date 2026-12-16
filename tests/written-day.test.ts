import { describe, expect, it } from "vitest";
import { SITE_TIME_ZONE } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

const day = (at: Date, locale: string) => new Intl.DateTimeFormat(locale, { timeZone: SITE_TIME_ZONE, day: "numeric", month: "long", year: "numeric" }).format(at);

describe("when something was written", () => {
  it("is the family's day, not the server's: a letter saved just after midnight belongs to the new day", () => {
    const savedAt = new Date("2026-12-16T23:40:00Z"); // 00:40 on the 17th where the family lives
    expect(day(savedAt, "en-GB")).toBe("17 December 2026");
    expect(day(new Date("2026-07-16T22:30:00Z"), "en-GB")).toBe("17 July 2026"); // summer time too
  });

  it("says it is the day of writing, not the memory's own date", () => {
    expect(MESSAGES.en.common.writtenOn("17 December 2026")).toBe("written on 17 December 2026");
    expect(MESSAGES.de.common.writtenOn("17. Dezember 2026")).toBe("geschrieben am 17. Dezember 2026");
    expect(MESSAGES.he.common.writtenOn("17 בדצמבר 2026")).toBe("נכתב ב־17 בדצמבר 2026");
    expect(MESSAGES.he.common.writtenIn("דצמבר 2026")).toBe("נכתב בדצמבר 2026");
    expect(MESSAGES.de.common.writtenIn("Dezember 2026")).toBe("geschrieben im Dezember 2026");
  });
});
