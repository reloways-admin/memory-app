import { describe, expect, it } from "vitest";
import { AUDIO_PATH, PEAK_COUNT, audioExtOf, audioPathFor, audioTypeOf, cleanPeaks, formatDuration, peaksOf, quietPeaks } from "@/lib/audio";
import { dateFromFileName } from "@/lib/import/filename-date";

describe("recordings", () => {
  it("keeps a file under the extension its name says, else by its type", () => {
    expect(audioExtOf({ name: "PTT-20190812-WA0007.opus", type: "" })).toBe("opus");
    expect(audioExtOf({ name: "Neue Aufnahme 3.m4a", type: "audio/x-m4a" })).toBe("m4a");
    expect(audioExtOf({ name: "song.MP3" })).toBe("mp3");
    expect(audioExtOf({ name: "recording", type: "audio/webm;codecs=opus" })).toBe("webm");
    expect(audioExtOf({ name: "", type: "audio/mp4" })).toBe("m4a");
    expect(audioExtOf({ name: "photo.jpg", type: "image/jpeg" })).toBeNull();
    expect(audioExtOf({ name: "movie.mov", type: "video/quicktime" })).toBeNull();
  });

  it("stores a recording only as m/<id>/audio.<ext>, sent with its own type", () => {
    const path = audioPathFor("abc12345", "opus");
    expect(path).toBe("m/abc12345/audio.opus");
    expect(AUDIO_PATH.test(path)).toBe(true);
    expect(AUDIO_PATH.test("m/abc12345/video.mov")).toBe(false);
    expect(audioTypeOf("m/abc12345/audio.m4a")).toBe("audio/mp4");
    expect(audioTypeOf("m/abc12345/audio.opus")).toBe("audio/ogg");
  });

  it("writes lengths as people read them", () => {
    expect(formatDuration(48)).toBe("0:48");
    expect(formatDuration(221.4)).toBe("3:41");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("");
    expect(formatDuration(Infinity)).toBe("");
  });

  it("draws a waveform with the loudest part at full height", () => {
    const quiet = new Float32Array(48_000).map((_, i) => (i < 24_000 ? 0.05 : 0.2) * Math.sin(i / 7));
    const peaks = peaksOf([quiet]);
    expect(peaks).toHaveLength(PEAK_COUNT);
    expect(Math.max(...peaks)).toBe(100);
    expect(peaks[0]).toBeLessThan(peaks[PEAK_COUNT - 1]);
    expect(Math.min(...peaks)).toBeGreaterThanOrEqual(4);
    expect(peaksOf([new Float32Array(0)])).toEqual([]);
    expect(quietPeaks()).toHaveLength(PEAK_COUNT);
  });

  it("keeps only sane waveforms", () => {
    expect(cleanPeaks(Array(PEAK_COUNT).fill(50))).toHaveLength(PEAK_COUNT);
    expect(cleanPeaks(Array(PEAK_COUNT).fill(150))?.[0]).toBe(100);
    expect(cleanPeaks([1, 2, 3])).toBeNull();
    expect(cleanPeaks(Array(PEAK_COUNT).fill("x"))).toBeNull();
    expect(cleanPeaks("nope")).toBeNull();
  });

  it("dates a WhatsApp voice message by its name", () => {
    expect(dateFromFileName("PTT-20190812-WA0007.opus", new Date("2026-12-02"))?.day).toBe("2019-08-12");
    expect(dateFromFileName("AUD-20140309-WA0001.m4a", new Date("2026-12-02"))?.day).toBe("2014-03-09");
  });
});
