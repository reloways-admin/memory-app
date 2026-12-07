import { describe, expect, it } from "vitest";
import { yearAskEmail } from "@/lib/year-ask-mail";

/** The email to someone asked which year old photos are from (lib/year-ask-mail.ts). */
describe("the email asking which year", () => {
  const input = { asker: "Lena", who: "Ruth", count: 86, url: "https://example.test/years" };

  it("comes in the language of the person asked, with who asks", () => {
    expect(yearAskEmail("de", input).subject).toBe("Eine Frage von Lena: Aus welchem Jahr sind diese Fotos?");
    expect(yearAskEmail("en", input).subject).toBe("A question from Lena: which year are these photos from?");
    expect(yearAskEmail("he", input).subject).toBe("שאלה מאת Lena: מאיזו שנה התמונות האלה?");
  });

  it("says how many photos, of whom, and has one button to the list", () => {
    const { html } = yearAskEmail("de", input);
    expect(html).toContain("86 alten Fotos von Ruth");
    expect(html).toContain('href="https://example.test/years"');
    expect(html).toContain("Zu den Fotos");
    expect(yearAskEmail("en", { ...input, count: 1 }).html).toContain("an old photo of Ruth");
  });

  it("reads right to left in Hebrew", () => {
    expect(yearAskEmail("he", input).html).toContain('<html lang="he" dir="rtl">');
  });

  it("keeps names as text", () => {
    const { html } = yearAskEmail("en", { ...input, asker: `Karl "K" <b>` });
    expect(html).toContain("Karl &quot;K&quot; &lt;b&gt;");
    expect(html).not.toContain("<b>");
  });
});
