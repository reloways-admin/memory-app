/**
 * Movement in a slideshow ("תנועה: אוטומטית"): where a slide has moving seconds of its own, they
 * play once when the slide comes, without sound, and then the slide stands still until the next
 * one. A Live photo plays its clip (all of it, at most MOVE.live seconds) and settles back on its
 * photo; a video kept here plays a short piece (MOVE.video seconds) and stops on its last frame.
 * The system chooses the piece: from the start of a short video, a second in on a longer one
 * (phones shake as they start). "Photos only" (movement off) leaves every slide still.
 * The player (components/shows/ShowPlayer.tsx) and the video (components/shows/ShowVideo.tsx)
 * follow the same rule, so the downloaded film moves as the slideshow does.
 */

export const MOVE = {
  /** The most seconds of a Live photo's clip. */
  live: 4,
  /** The seconds of a video's piece. */
  video: 5,
  /** Seconds a Live photo's last frame takes to settle back into its photo. */
  settle: 0.5,
  /** Seconds the still picture stands, at least, before the next slide comes. */
  rest: 1,
} as const;

export type Move = {
  /** The clip or the video (a media address). */
  src: string;
  kind: "live" | "video";
  /** Where the piece starts in it, in seconds. */
  from: number;
  /** The most seconds to play; less when the clip ends sooner or the slide is short (movingFor). */
  length: number;
};

/** What a slide may move with: a photo's Live clip, or a kept video and its length. */
export function moveOf(card: {
  kind: string;
  clip: string | null;
  video: string | null;
  duration: number | null;
}): Move | null {
  if (card.kind === "photo" && card.clip) return { src: card.clip, kind: "live", from: 0, length: MOVE.live };
  if (card.kind === "video" && card.video) {
    const duration = card.duration && card.duration > 0 ? card.duration : null;
    const from = duration !== null && duration > MOVE.video + 2 ? 1 : 0;
    return { src: card.video, kind: "video", from, length: duration === null ? MOVE.video : Math.min(MOVE.video, duration - from) };
  }
  return null;
}

/**
 * The seconds it moves on a slide of `seconds`: its piece, held to the clip's own end (when known)
 * and leaving the still picture at least MOVE.rest seconds (and a Live photo time to settle).
 */
export function movingFor(move: Move, seconds: number, clipSeconds: number | null = null): number {
  const room = seconds - MOVE.rest - (move.kind === "live" ? MOVE.settle : 0);
  const left = clipSeconds !== null && Number.isFinite(clipSeconds) ? clipSeconds - move.from : move.length;
  return Math.max(0, Math.min(move.length, left, room));
}
