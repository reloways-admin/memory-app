import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/lib/i18n/messages";

describe("To review says where what is approved goes", () => {
  it("says the personal area while the selection is on, everyone while it is off", () => {
    const he = MESSAGES.he.import.steps;
    expect(he.youPublish("לאשר 3 תמונות", true)).toContain("נכנסות לאישי");
    expect(he.youPublish("לאשר 3 תמונות")).toContain("יופיעו לכולם");
    expect(MESSAGES.de.import.steps.youPublish("3 freigeben", true)).toContain("persönlichen Bereich");
    expect(MESSAGES.en.import.steps.youPublish("Publish 3", true)).toContain("personal area");
  });

  it("has every line in all three languages", () => {
    for (const lang of ["he", "de", "en"] as const) {
      const goes = MESSAGES[lang].goes;
      for (const key of ["intro", "personal", "everyone", "links", "events", "inSelection", "everyoneSees", "withoutWords"] as const) expect(goes[key].length).toBeGreaterThan(3);
    }
  });
});
