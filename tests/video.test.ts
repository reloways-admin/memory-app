import { describe, expect, it } from "vitest";
import { parseVideoUrl } from "@/lib/video";

describe("parseVideoUrl", () => {
  it("reads YouTube links in their usual shapes", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "youtube.com/embed/dQw4w9WgXcQ",
    ]) {
      const video = parseVideoUrl(url);
      expect(video?.provider).toBe("youtube");
      expect(video?.embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0");
    }
  });
  it("reads Vimeo, with an unlisted hash", () => {
    expect(parseVideoUrl("https://vimeo.com/123456789")?.embedUrl).toBe("https://player.vimeo.com/video/123456789");
    expect(parseVideoUrl("https://vimeo.com/123456789/abcdef1234")?.embedUrl).toBe("https://player.vimeo.com/video/123456789?h=abcdef1234");
  });
  it("reads Google Drive files", () => {
    expect(parseVideoUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")?.embedUrl).toBe(
      "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview",
    );
  });
  it("refuses everything else", () => {
    for (const url of ["", "https://example.com/video.mp4", "javascript:alert(1)", "https://youtube.com/watch?v=short", "https://evil.com/?v=dQw4w9WgXcQ"]) {
      expect(parseVideoUrl(url)).toBeNull();
    }
  });
});
