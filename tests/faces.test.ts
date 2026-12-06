import { describe, expect, it } from "vitest";
import { AUTO_AFTER, distance, faceCrop, FACES_TO_LEARN, GROUP_FACE, groupFaces, nearestFaces, portraitQuality, portraitSquare, PATTERN_LENGTH, recognise, SAME_FACE, stillSure, SURE_FACE, SURE_VOTES, sureFaces, validBox, votesNeeded, frameInCrop, clearFace, MIN_FACE_SCORE, strayFaces } from "@/lib/faces";

/**
 * A pattern of length 1 at distance `d` (one minus the cosine) from the direction `base`, turned
 * towards the direction `k`. Two patterns turned towards different directions are 1 - (1-d1)(1-d2) apart.
 */
const at = (d: number, k = 1, base = 0) => {
  const out = new Array<number>(PATTERN_LENGTH).fill(0);
  out[base] = 1 - d;
  out[k] = Math.sqrt(Math.max(0, 1 - (1 - d) ** 2));
  return out;
};

describe("face patterns", () => {
  it("accepts a box that lies on the photo", () => {
    expect(validBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 })).toBe(true);
    expect(validBox({ x: 0.8, y: 0.2, w: 0.3, h: 0.4 })).toBe(false);
    expect(validBox({ x: 0.1, y: 0.2, w: 0, h: 0.4 })).toBe(false);
    expect(validBox({ x: -0.1, y: 0.2, w: 0.3, h: 0.4 })).toBe(false);
    expect(validBox(null)).toBe(false);
  });

  it("measures how far apart two patterns are: one minus their cosine", () => {
    expect(distance(at(0), at(0))).toBeCloseTo(0);
    expect(distance(at(0.3, 5), at(0))).toBeCloseTo(0.3);
    expect(distance(at(0.2, 5), at(0.1, 6))).toBeCloseTo(1 - 0.8 * 0.9);
    expect(distance(at(0, 1, 7), at(0))).toBeCloseTo(1);
  });
});

describe("suggesting faces for someone", () => {
  const named = [at(0), at(0.1, 1)];
  const faces = [
    { id: "far", pattern: at(0.9, 2) },
    { id: "near", pattern: at(0.1, 3) },
    { id: "nearest", pattern: at(0.12, 1) },
    { id: "edge", pattern: at(SAME_FACE, 4) },
  ];

  it("offers the nearest first, each measured to the nearest named face, and none too far", () => {
    expect(nearestFaces(named, faces, 10).map((face) => face.id)).toEqual(["nearest", "near", "edge"]);
  });

  it("keeps to the limit, and offers nothing before anyone was named", () => {
    expect(nearestFaces(named, faces, 1).map((face) => face.id)).toEqual(["nearest"]);
    expect(nearestFaces([], faces, 10)).toEqual([]);
  });
});

describe("showing just the face", () => {
  it("centres a square on the face, kept inside the photo", () => {
    const middle = faceCrop({ x: 0.45, y: 0.45, w: 0.1, h: 0.1 }, 1000, 1000);
    expect(middle.size).toBeCloseTo(100 / 0.22);
    expect(middle.x).toBeCloseTo(50);
    expect(middle.y).toBeCloseTo(50);
    const corner = faceCrop({ x: 0, y: 0, w: 0.1, h: 0.1 }, 1000, 1000);
    expect(corner.x).toBe(0);
    expect(corner.y).toBe(0);
  });

  it("never asks for more than the photo has", () => {
    const big = faceCrop({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, 800, 600);
    expect(big.size).toBeCloseTo(100 * (800 / 600));
    expect(big.y).toBe(50);
  });
});

describe("marking the sure faces without asking", () => {
  // Ten faces named by hand, each a little apart.
  const own = Array.from({ length: AUTO_AFTER }, (_, i) => at(0.05, 10 + i));
  const open = [
    { id: "sure", memoryId: "m1", pattern: at(0.1, 40) },
    { id: "loose", memoryId: "m2", pattern: at(0.45, 41) },
    { id: "twin-near", memoryId: "m3", pattern: at(0.05, 42) },
    { id: "twin-far", memoryId: "m3", pattern: at(0.15, 43) },
    { id: "theirs-already", memoryId: "m4", pattern: at(0.05, 44) },
    { id: "someone-else", memoryId: "m5", pattern: at(0.2, 45) },
  ];
  const others = [at(0.21, 45)];

  it("marks only faces near several of theirs, one a photo, none where they are already, none nearer someone else", () => {
    expect(distance(open[1].pattern, own[0])).toBeGreaterThan(SURE_FACE);
    expect(sureFaces(own, others, open, new Set(["m4"])).map((face) => face.id)).toEqual(["twin-near", "sure"]);
  });

  it("marks nothing before enough faces were named by hand", () => {
    expect(sureFaces(own.slice(0, AUTO_AFTER - 1), [], open, new Set())).toEqual([]);
  });

  it("needs several of theirs near, not one", () => {
    const one = [at(0), ...Array.from({ length: AUTO_AFTER - 1 }, (_, i) => at(0.9, 10 + i))];
    expect(sureFaces(one, [], [{ id: "x", memoryId: "m", pattern: at(0) }], new Set())).toEqual([]);
    expect(SURE_VOTES).toBeGreaterThan(1);
  });
});

describe("looking again at a name the site gave", () => {
  const own = Array.from({ length: AUTO_AFTER }, (_, i) => at(0.05, 10 + i));
  const face = at(0.1, 40);

  it("keeps it while it is still sure by the same rule", () => {
    expect(stillSure(face, own, [at(0.3, 50)])).toBe(true);
  });

  it("lets it go once a face named for someone else is nearer, or too few of theirs are known", () => {
    expect(stillSure(face, own, [at(0.1, 40)])).toBe(false);
    expect(stillSure(face, own.slice(0, AUTO_AFTER - 1), [])).toBe(false);
  });
});

describe("how many faces named by hand must be near", () => {
  it("grows with the faces named by hand: a tenth of them, at least three", () => {
    expect(votesNeeded(10)).toBe(3);
    expect(votesNeeded(40)).toBe(4);
    expect(votesNeeded(198)).toBe(20);
  });

  it("a few wrong yeses among many don't make someone else's face sure", () => {
    // 40 named by hand: 3 of them (wrongly) another face X, the rest far from X.
    const x = at(0, 1, 30);
    const own = [...Array.from({ length: 3 }, (_, i) => at(0.1, 31 + i, 30)), ...Array.from({ length: 37 }, (_, i) => at(0.05, 100 + i))];
    expect(sureFaces(own, [], [{ id: "x", memoryId: "m", pattern: x }], new Set())).toEqual([]);
    // With a fourth near, a tenth of 40, it is.
    const more = [at(0.1, 35, 30), ...own.slice(0, 39)];
    expect(sureFaces(more, [], [{ id: "x", memoryId: "m", pattern: x }], new Set()).map((face) => face.id)).toEqual(["x"]);
  });
});

describe("who is in a photo being added", () => {
  const known = new Map([
    ["anna", Array.from({ length: AUTO_AFTER }, (_, i) => at(0.05, 10 + i, 0))],
    ["daniel", Array.from({ length: FACES_TO_LEARN + 1 }, (_, i) => at(0.05, 60 + i, 1))],
    ["karl", Array.from({ length: FACES_TO_LEARN - 1 }, (_, i) => at(0.05, 80 + i, 2))],
  ]);
  const face = (pattern: number[], score: number | null = 0.95) => ({ pattern, score });

  it("fills in whom it is sure of, asks about whom it is near, and says nothing of the rest", () => {
    const who = recognise(
      [
        face(at(0.1, 50, 0)), // Anna, near all ten of hers: filled in
        face(at(0.3, 70, 1)), // near Daniel, who has only four named: asked about
        face(at(0, 1, 100)), // a stranger
        face(at(0.1, 51, 0), 0.5), // like Anna, but the finder was unsure it is a face
        face(at(0.05, 90, 2)), // Karl has too few named to go by
      ],
      known,
    );
    expect(who.map((item) => [item.sure, item.ask])).toEqual([
      ["anna", null],
      [null, "daniel"],
      [null, null],
      [null, null],
      [null, null],
    ]);
  });

  it("puts a person on a photo once: the nearer face keeps them", () => {
    const who = recognise([face(at(0.2, 52, 0)), face(at(0.1, 53, 0))], known);
    expect(who.map((item) => item.sure)).toEqual([null, "anna"]);
  });

  it("asks rather than fills in when someone else's faces are as near", () => {
    const twins = new Map([...known, ["ruth", Array.from({ length: AUTO_AFTER }, (_, i) => at(0.05, 10 + i, 0))]]);
    const [only] = recognise([face(at(0.1, 54, 0))], twins);
    expect(only.sure).toBeNull();
    expect(only.ask).not.toBeNull();
  });

  it("says nothing about a face without a pattern", () => {
    expect(recognise([{ pattern: [], score: 0.9 }], known)).toEqual([{ sure: null, ask: null, distance: null }]);
  });
});

describe("the frame on the face a question is about", () => {
  it("lies where the face is inside its square", () => {
    // A wide photo, a face left of the middle: the frame sits in the middle of its own square.
    const box = { x: 0.3, y: 0.4, w: 0.1, h: 0.15 };
    const crop = faceCrop(box, 2000, 1000);
    const frame = frameInCrop(box, 2000, 1000, crop);
    expect(frame.left + frame.width / 2).toBeCloseTo(50, 0);
    expect(frame.top + frame.height / 2).toBeCloseTo(50, 0);
    expect(frame.width).toBeGreaterThan(30);
    expect(frame.width).toBeLessThan(60);
  });

  it("follows the face to the edge when the square can't be centred on it", () => {
    const box = { x: 0, y: 0, w: 0.1, h: 0.2 };
    const frame = frameInCrop(box, 1000, 1000, faceCrop(box, 1000, 1000));
    expect(frame.left).toBeCloseTo(0, 5);
    expect(frame.top).toBeCloseTo(0, 5);
  });
});

describe("asking only about faces that are likely theirs", () => {
  it("leaves out a face nearer to someone else's named faces", () => {
    const named = [at(0)];
    const faces = [
      { id: "theirs", pattern: at(0.2, 3) },
      { id: "someone-else", pattern: at(0.3, 1) },
    ];
    const others = [at(0.31, 1)];
    expect(nearestFaces(named, faces, 10).map((face) => face.id)).toEqual(["theirs", "someone-else"]);
    expect(nearestFaces(named, faces, 10, SAME_FACE, others).map((face) => face.id)).toEqual(["theirs"]);
  });

  it("asks only about clear faces, not what the finder was unsure of", () => {
    expect(clearFace(0.98)).toBe(true);
    expect(clearFace(MIN_FACE_SCORE)).toBe(true);
    expect(clearFace(0.62)).toBe(false);
    expect(clearFace(null)).toBe(true);
  });
});

describe("grouping faces that look alike", () => {
  const face = (id: string, memoryId: string, pattern: number[]) => ({ id, memoryId, pattern });

  it("groups faces on different photos that are near each other, and leaves out small groups", () => {
    const groups = groupFaces([
      face("a1", "m1", at(0.05, 10, 0)),
      face("a2", "m2", at(0.05, 11, 0)),
      face("a3", "m3", at(0.05, 12, 0)),
      face("b1", "m1", at(0.05, 20, 1)),
      face("b2", "m4", at(0.05, 21, 1)),
      face("c1", "m5", at(0, 1, 2)),
    ]);
    // Anna-like faces on 3 photos make a group; the two of B are on 2 photos only; C is alone.
    expect(groups).toEqual([{ groupId: "a1", ids: ["a1", "a2", "a3"], photos: 3 }]);
  });

  it("never links two faces on the same photo, and keeps strangers apart", () => {
    const twins = groupFaces([face("x1", "m1", at(0.05, 10)), face("x2", "m1", at(0.05, 11)), face("x3", "m2", at(0.05, 12))], GROUP_FACE, 2);
    // x1 and x2 are on one photo; both link to x3, so all three are one person's faces, on 2 photos.
    expect(twins[0].photos).toBe(2);
    const apart = groupFaces([face("y1", "m1", at(0, 1, 0)), face("y2", "m2", at(0, 1, 3)), face("y3", "m3", at(0, 1, 4))], GROUP_FACE, 1);
    expect(apart.map((group) => group.ids.length)).toEqual([1, 1, 1]);
  });
});

describe("the best face for someone's picture", () => {
  // A face 200 pixels wide on a 1000 by 1000 photo, its five points given in pixels.
  const face = (points: number[], score = 0.95) => ({ box: { x: 0.4, y: 0.3, w: 0.2, h: 0.25 }, points: points.map((n) => n / 1000), score });
  const straight = face([460, 400, 540, 400, 500, 450, 470, 490, 530, 490]);

  it("likes a face looking straight ahead, level and upright", () => {
    expect(portraitQuality(straight, 1000, 1000)).toBeGreaterThan(0.8);
  });

  it("leaves out a face turned aside, tilted, or upside down", () => {
    expect(portraitQuality(face([460, 400, 540, 400, 535, 450, 470, 490, 530, 490]), 1000, 1000)).toBe(0);
    expect(portraitQuality(face([460, 390, 540, 420, 500, 450, 470, 490, 530, 490]), 1000, 1000)).toBe(0);
    expect(portraitQuality(face([460, 450, 540, 450, 500, 400, 470, 380, 530, 380]), 1000, 1000)).toBe(0);
    expect(portraitQuality({ ...straight, points: null }, 1000, 1000)).toBe(0);
  });

  it("likes the straighter and the larger face more", () => {
    const aside = face([460, 400, 540, 400, 515, 450, 470, 490, 530, 490]);
    expect(portraitQuality(straight, 1000, 1000)).toBeGreaterThan(portraitQuality(aside, 1000, 1000));
    expect(portraitQuality(straight, 1000, 1000)).toBeGreaterThan(portraitQuality(straight, 500, 500));
  });

  it("cuts a square around the face kept inside the photo, or the middle when there is no face", () => {
    const square = portraitSquare({ x: 0.4, y: 0.3, w: 0.2, h: 0.25 }, 1000, 800);
    expect(square.side).toBe(Math.round(Math.min(800, 0.25 * 800 * 2.1, 0.2 * 1000 * 2.1)));
    expect(square.left).toBeGreaterThanOrEqual(0);
    expect(square.left + square.side).toBeLessThanOrEqual(1000);
    expect(square.top + square.side).toBeLessThanOrEqual(800);
    expect(portraitSquare(null, 1000, 800)).toEqual({ left: 100, top: 0, side: 800 });
    const corner = portraitSquare({ x: 0, y: 0, w: 0.3, h: 0.3 }, 1000, 1000);
    expect(corner).toMatchObject({ left: 0, top: 0 });
  });
});

describe("the bits of a face taken for faces of their own", () => {
  const big = { id: "big", box: { x: 0.3, y: 0.2, w: 0.3, h: 0.4 }, personId: "anna", score: 0.95 };
  it("leaves out an unclear small box touching a face (an ear), and a small box inside one (a chin)", () => {
    const ear = { id: "ear", box: { x: 0.26, y: 0.45, w: 0.05, h: 0.06 }, personId: null, score: 0.7 };
    const chin = { id: "chin", box: { x: 0.4, y: 0.5, w: 0.06, h: 0.06 }, personId: null, score: 0.9 };
    expect([...strayFaces([big, ear, chin])].sort()).toEqual(["chin", "ear"]);
  });
  it("keeps a real small face beside someone (a child), a box far away, and anything named", () => {
    const child = { id: "child", box: { x: 0.6, y: 0.5, w: 0.1, h: 0.12 }, personId: null, score: 0.92 };
    const far = { id: "far", box: { x: 0.85, y: 0.85, w: 0.04, h: 0.04 }, personId: null, score: 0.65 };
    const named = { id: "named", box: { x: 0.4, y: 0.5, w: 0.06, h: 0.06 }, personId: "paul", score: 0.9 };
    expect(strayFaces([big, child, far, named]).size).toBe(0);
  });
});
