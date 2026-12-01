import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { invitationPreview } = await import("@/lib/mail");

describe("the invitation email", () => {
  it("shows the chosen photo, round, above the name", () => {
    const { html } = invitationPreview("de", "Ruth", "Lena", "Daniel", "https://example.org/p/abcdefgh12345678.jpg");
    expect(html).toContain('<img src="https://example.org/p/abcdefgh12345678.jpg"');
    expect(html).toContain("border-radius:44px");
    expect(html.indexOf("<img")).toBeLessThan(html.indexOf("Hallo Lena"));
  });

  it("goes out without a photo when none is chosen, and keeps Hebrew to the right", () => {
    expect(invitationPreview("de", "Ruth", "Lena", null).html).not.toContain("<img");
    const hebrew = invitationPreview("he", "רות", "לנה", null, "https://example.org/p/abcdefgh12345678.jpg").html;
    expect(hebrew).toContain('dir="rtl"');
    expect(hebrew).toContain('align="right"');
  });

  it("an address with quotes cannot break out of the image", () => {
    const { html } = invitationPreview("en", "Ruth", "Lena", null, 'https://example.org/p/x.jpg" onerror="alert(1)');
    expect(html).not.toContain('onerror="alert');
  });
});
