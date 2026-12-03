import { describe, expect, it } from "vitest";
import { browserLang } from "@/lib/i18n/browser-lang";

describe("browserLang", () => {
  it("takes the first of the site's languages, in the browser's order", () => {
    expect(browserLang("he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7")).toBe("he");
    expect(browserLang("de-AT,de;q=0.9")).toBe("de");
    expect(browserLang("fr-FR,fr;q=0.9,en;q=0.5,de;q=0.4")).toBe("en");
  });
  it("follows the weights, and knows Hebrew's old code", () => {
    expect(browserLang("en;q=0.3,de;q=0.8")).toBe("de");
    expect(browserLang("iw-IL")).toBe("he");
  });
  it("gives nothing when none of the three is asked for", () => {
    expect(browserLang("fr-FR,fr;q=0.9")).toBeNull();
    expect(browserLang("")).toBeNull();
    expect(browserLang(null)).toBeNull();
    expect(browserLang("de;q=0")).toBeNull();
  });
});
