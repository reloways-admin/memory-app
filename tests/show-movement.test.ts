import { describe, expect, it } from "vitest";
import { MOVE, moveOf, movingFor } from "@/lib/show-movement";

describe("moveOf", () => {
  it("moves a Live photo from the start of its clip", () => {
    expect(moveOf({ kind: "photo", clip: "/media/m/a/live.mov", video: null, duration: null })).toEqual({
      src: "/media/m/a/live.mov",
      kind: "live",
      from: 0,
      length: MOVE.live,
    });
  });

  it("leaves a photo without a clip, and a story, still", () => {
    expect(moveOf({ kind: "photo", clip: null, video: null, duration: null })).toBeNull();
    expect(moveOf({ kind: "story", clip: null, video: null, duration: null })).toBeNull();
  });

  it("plays a piece of a kept video, a second in on a longer one", () => {
    expect(moveOf({ kind: "video", clip: null, video: "/media/m/b/video.mp4", duration: 60 })).toMatchObject({ kind: "video", from: 1, length: MOVE.video });
    expect(moveOf({ kind: "video", clip: null, video: "/media/m/b/video.mp4", duration: 3 })).toMatchObject({ from: 0, length: 3 });
    expect(moveOf({ kind: "video", clip: null, video: "/media/m/b/video.mp4", duration: null })).toMatchObject({ from: 0, length: MOVE.video });
  });

  it("leaves a video only linked from another site still", () => {
    expect(moveOf({ kind: "video", clip: null, video: null, duration: 60 })).toBeNull();
  });
});

describe("movingFor", () => {
  const live = { src: "x", kind: "live" as const, from: 0, length: MOVE.live };
  const video = { src: "y", kind: "video" as const, from: 1, length: MOVE.video };

  it("plays the whole piece on a long slide", () => {
    expect(movingFor(live, 8)).toBe(MOVE.live);
    expect(movingFor(video, 8)).toBe(MOVE.video);
  });

  it("stops where the clip ends", () => {
    expect(movingFor(live, 8, 2.5)).toBe(2.5);
    expect(movingFor(video, 8, 3)).toBe(2);
  });

  it("leaves the still picture time on a short slide", () => {
    expect(movingFor(live, 3)).toBe(3 - MOVE.rest - MOVE.settle);
    expect(movingFor(video, 3)).toBe(3 - MOVE.rest);
  });

  it("never runs below nothing", () => {
    expect(movingFor(video, 8, 0.5)).toBe(0);
    expect(movingFor(live, 1)).toBe(0);
  });
});
