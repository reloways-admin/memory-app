import { describe, expect, it } from "vitest";
import { birthdayOf, easter, holidayGroups, holidayName, holidaysIn, monthAndDay, ownDayIn } from "@/lib/holidays";

const find = (year: number, id: string, sets: Parameters<typeof holidaysIn>[1]) => holidaysIn(year, sets).find((holiday) => holiday.id === id);

describe("days that come back every year", () => {
  it("finds Easter", () => {
    expect(easter(2024)).toBe("2024-03-31");
    expect(easter(2025)).toBe("2025-04-20");
    expect(easter(2026)).toBe("2026-04-05");
  });

  it("knows the German and Christian holidays", () => {
    expect(find(2025, "christmas", ["christian"])).toMatchObject({ from: "2025-12-24", to: "2025-12-26", key: "christmas:2025-12-24" });
    expect(find(2025, "easter", ["christian"])).toMatchObject({ from: "2025-04-18", to: "2025-04-21" });
    expect(find(2025, "new_year", ["christian"])).toMatchObject({ from: "2025-12-31", to: "2026-01-01" });
    expect(find(2025, "pesach", ["christian"])).toBeUndefined();
  });

  it("knows the Jewish holidays, from the evening before", () => {
    expect(find(2024, "pesach", ["jewish"])).toMatchObject({ from: "2024-04-22", to: "2024-04-30" });
    expect(find(2024, "rosh_hashana", ["jewish"])).toMatchObject({ from: "2024-10-02", to: "2024-10-04" });
    expect(find(2024, "hanukkah", ["jewish"])).toMatchObject({ from: "2024-12-25", to: "2025-01-02" });
    // Purim is in Adar II in a leap year, in Adar otherwise.
    expect(find(2024, "purim", ["jewish"])).toMatchObject({ from: "2024-03-23", to: "2024-03-24" });
    expect(find(2025, "purim", ["jewish"])).toMatchObject({ from: "2025-03-13", to: "2025-03-14" });
  });

  it("knows the Muslim holidays", () => {
    expect(find(2025, "eid_fitr", ["muslim"])).toMatchObject({ from: "2025-03-30", to: "2025-04-01" });
  });

  it("names a holiday with its year, in each language", () => {
    const christmas = find(2025, "christmas", ["christian"])!;
    expect(holidayName(christmas, "de")).toBe("Weihnachten 2025");
    expect(holidayName(christmas, "he")).toBe("חג המולד 2025");
    expect(holidayName(ownDayIn(2025, { id: "a", title: "Klaus' Geburtstag", month: 5, day: 7, kind: "birthday" }), "de")).toBe("Klaus' Geburtstag 2025");
  });

  it("writes a birthday the way each language does", () => {
    expect(birthdayOf({ de: "Ruth", en: "Ruth", he: "רות" })).toEqual({ de: "Ruths Geburtstag", en: "Ruth's birthday", he: "יום ההולדת של רות" });
    expect(birthdayOf({ de: "Klaus", en: "Klaus", he: "קלאוס" }).de).toBe("Klaus' Geburtstag");
  });

  it("keeps 29 February on 28 February in other years", () => {
    expect(ownDayIn(2025, { id: "b", title: "x", month: 2, day: 29, kind: "birthday" }).from).toBe("2025-02-28");
    expect(ownDayIn(2024, { id: "b", title: "x", month: 2, day: 29, kind: "birthday" }).from).toBe("2024-02-29");
  });

  it("suggests the holidays that have photos", () => {
    const items = [
      { id: "1", day: "2025-12-24" },
      { id: "2", day: "2025-12-24" },
      { id: "3", day: "2025-12-26" },
      { id: "4", day: "2025-12-28" },
      { id: "5", day: "2025-05-07" },
      { id: "6", day: "2025-02-14" },
      { id: "7", day: null },
    ];
    const own = [{ id: "j", title: "Klaus' Geburtstag", month: 5, day: 7, kind: "birthday" as const }];
    const groups = holidayGroups(items, { sets: ["christian"], own });
    expect(groups.map((group) => [group.holiday.id, group.first, group.ids])).toEqual([
      ["own-j", "2025-05-07", ["5"]],
      ["christmas", "2025-12-24", ["1", "2", "3"]],
    ]);
    // Days already kept as something else are left to it.
    expect(holidayGroups(items, { sets: ["christian"], taken: (day) => day === "2025-12-26" })).toEqual([]);
  });

  it("finds a holiday that started the year before", () => {
    const items = ["2025-01-01", "2025-01-01", "2025-01-02"].map((day, i) => ({ id: String(i), day }));
    expect(holidayGroups(items, { sets: ["jewish"] }).map((group) => group.holiday.key)).toEqual(["hanukkah:2024-12-25"]);
  });

  it("reads a month and day the way a family writes a date", () => {
    expect(monthAndDay("1987-05-07")).toEqual({ month: 5, day: 7 });
    expect(monthAndDay("7.5.1987")).toEqual({ month: 5, day: 7 });
    expect(monthAndDay("1987")).toBeNull();
    expect(monthAndDay(null)).toBeNull();
  });
});
