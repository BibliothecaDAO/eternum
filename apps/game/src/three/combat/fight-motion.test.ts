import { Group } from "three";
import { expect, it } from "vitest";

import { FightMotion } from "./fight-motion";

const FRAME = 1 / 60;

const standing = () => {
  const figure = new Group();
  const body = new Group();
  body.position.z = 0.5;
  figure.scale.setScalar(2);
  figure.position.set(3, 0, 4);
  figure.add(body);
  const motion = new FightMotion(figure);
  const forward = () => (body.position.z - 0.5) * 2;
  const playedFor = (seconds: number) => {
    const seen = { nearest: 0, furthestBack: 0, clip: 0 };
    for (let frame = 0; frame < Math.round(seconds / FRAME); frame += 1) {
      seen.clip += motion.update(FRAME);
      seen.nearest = Math.max(seen.nearest, forward());
      seen.furthestBack = Math.min(seen.furthestBack, forward());
    }
    return seen;
  };
  return { figure, motion, forward, playedFor };
};

it("steps the striker in until it meets its foe at the blow, holds it there a moment, then sets it back in its place", () => {
  const { figure, motion, forward, playedFor } = standing();
  motion.stepIn({ meetsIn: 0.4, leavesIn: 0.4 });
  playedFor(0.1);
  expect(forward()).toBe(0);
  expect(playedFor(0.32).nearest).toBeGreaterThan(0.8);
  const { clip } = playedFor(1);
  expect(clip).toBeCloseTo(0.94, 2);
  expect(forward()).toBe(0);
  expect(figure.position.toArray()).toEqual([3, 0, 4]);
});

it("keeps a striker close to its foe until it leaves", () => {
  const { motion, forward, playedFor } = standing();
  motion.stepIn({ meetsIn: 0.3, leavesIn: 0.8 });
  playedFor(0.7);
  expect(forward()).toBeCloseTo(0.85);
  playedFor(0.6);
  expect(forward()).toBe(0);
});

it("holds a struck figure still at the blow, then pushes it back by a great one alone", () => {
  const { motion, forward, playedFor } = standing();
  motion.struck(true);
  expect(playedFor(3 * FRAME)).toEqual({ nearest: 0, furthestBack: 0, clip: 0 });
  expect(playedFor(0.5).furthestBack).toBeLessThan(-0.13);
  expect(forward()).toBe(0);

  motion.struck(false);
  expect(playedFor(0.5).furthestBack).toBe(0);
});
