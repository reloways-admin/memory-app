import { describe, expect, it } from "vitest";
import { dayOf, isGoogleAlbumUrl, isGoogleImageUrl, parseAlbumHtml, sized } from "@/lib/import/google-album";

// A small page in the shape Google's shared album pages have (made up: ids, addresses and times).
const PAGE = `<html><head><meta property="og:title" content="Sylt &amp; Sommer 2014"></head><body>
<script>AF_initDataCallback({key: 'ds:1', data:[null,[["AF1QipAAAAAAAAAAAAAAAA1",["https://lh3.googleusercontent.com/pw/AAA111",4032,3024,null,null,null,null,null,null,[1]],1405768800000,"x",null,1405769000000],
["AF1QipBBBBBBBBBBBBBBBB2",["https://lh3.googleusercontent.com/pw/BBB222",3024,4032,null],1405790700000],
["AF1QipAAAAAAAAAAAAAAAA1",["https://lh3.googleusercontent.com/pw/AAA111",4032,3024],1405768800000],
["AF1QipCCCCCCCCCCCCCCCC3",["https://evil.example.com/pw/CCC",100,100],1405790700000]]]});</script></body></html>`;

describe("shared Google Photos albums", () => {
  it("knows an album link", () => {
    expect(isGoogleAlbumUrl("https://photos.app.goo.gl/AbCdEf123")).toBe(true);
    expect(isGoogleAlbumUrl("https://photos.google.com/share/AF1Qip123?key=abc")).toBe(true);
    expect(isGoogleAlbumUrl("https://photos.google.com/u/0/photos")).toBe(false);
    expect(isGoogleAlbumUrl("http://photos.app.goo.gl/AbCdEf123")).toBe(false);
    expect(isGoogleAlbumUrl("https://evil.com/photos.app.goo.gl")).toBe(false);
  });
  it("downloads only from Google's photo servers", () => {
    expect(isGoogleImageUrl("https://lh3.googleusercontent.com/pw/AAA")).toBe(true);
    expect(isGoogleImageUrl("https://lh3.googleusercontent.com.evil.com/pw/AAA")).toBe(false);
    expect(isGoogleImageUrl("http://lh3.googleusercontent.com/pw/AAA")).toBe(false);
  });
  it("reads the items once each, with sizes and times", () => {
    const album = parseAlbumHtml(PAGE);
    expect(album.title).toBe("Sylt & Sommer 2014");
    expect(album.items).toEqual([
      { id: "AF1QipAAAAAAAAAAAAAAAA1", baseUrl: "https://lh3.googleusercontent.com/pw/AAA111", width: 4032, height: 3024, takenAt: 1405768800000 },
      { id: "AF1QipBBBBBBBBBBBBBBBB2", baseUrl: "https://lh3.googleusercontent.com/pw/BBB222", width: 3024, height: 4032, takenAt: 1405790700000 },
    ]);
    expect(dayOf(1405768800000).date).toBe("2014-07-19");
    expect(sized("https://lh3.googleusercontent.com/pw/AAA111", 640)).toBe("https://lh3.googleusercontent.com/pw/AAA111=w640-h640");
  });
  it("finds nothing in a page it doesn't know, without failing", () => {
    expect(parseAlbumHtml("<html>nothing</html>").items).toEqual([]);
  });
});
