import { describe, expect, it } from "vitest";
import { videoRecordedAt } from "@/lib/import/video-date";

function box(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + body.length);
  new DataView(out.buffer).setUint32(0, out.length);
  out.set([...type].map((c) => c.charCodeAt(0)), 4);
  out.set(body, 8);
  return out;
}

function mvhd(when: Date): Uint8Array {
  const body = new Uint8Array(100);
  new DataView(body.buffer).setUint32(4, Math.floor(when.getTime() / 1000) + 2_082_844_800);
  return box("mvhd", body);
}

function file(...boxes: Uint8Array[]) {
  const bytes = new Uint8Array(boxes.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of boxes) {
    bytes.set(b, at);
    at += b.length;
  }
  return { read: async (start: number, length: number) => bytes.slice(start, start + length), size: bytes.length };
}

describe("when a video was recorded", () => {
  const when = new Date("2019-05-12T10:30:00Z");

  it("reads the movie box, wherever it stands in the file", () => {
    const front = file(box("ftyp", new Uint8Array(8)), box("moov", mvhd(when)), box("mdat", new Uint8Array(64)));
    const back = file(box("ftyp", new Uint8Array(8)), box("mdat", new Uint8Array(64)), box("moov", mvhd(when)));
    return Promise.all([
      expect(videoRecordedAt(front.read, front.size)).resolves.toEqual(when),
      expect(videoRecordedAt(back.read, back.size)).resolves.toEqual(when),
    ]);
  });

  it("knows nothing without a movie box, or with an empty date", async () => {
    const none = file(box("ftyp", new Uint8Array(8)), box("mdat", new Uint8Array(16)));
    expect(await videoRecordedAt(none.read, none.size)).toBeNull();
    const empty = file(box("moov", box("mvhd", new Uint8Array(100))));
    expect(await videoRecordedAt(empty.read, empty.size)).toBeNull();
  });
});
