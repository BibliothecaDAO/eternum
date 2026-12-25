import { Group, Vector3 } from "three";
import { expect, it, vi } from "vitest";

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

it("goes its steps one after the other at an even pace, tells when it has arrived, and stands in its own place again", () => {
  const { figure, motion, forward, playedFor } = standing();
  const arrivals: number[] = [];
  motion.go([{ forward: 0.8, seconds: 0.4 }], () => arrivals.push(forward()));
  playedFor(0.2);
  expect(forward()).toBeCloseTo(0.4);
  playedFor(0.3);
  expect(forward()).toBeCloseTo(0.8);
  expect(arrivals).toHaveLength(1);
  const body = figure.children[0];
  motion.go([
    { heading: Math.PI, seconds: 0.1 },
    { forward: 0, seconds: 0.4 },
    { heading: 0, seconds: 0.1 },
  ]);
  playedFor(0.3);
  expect(Math.abs(body.quaternion.y)).toBeCloseTo(1);
  playedFor(0.4);
  expect(forward()).toBeCloseTo(0);
  expect(body.quaternion.y).toBeCloseTo(0);
  expect(figure.position.toArray()).toEqual([3, 0, 4]);
});

it("still shows the heading it had the moment its figure is turned, then comes round", () => {
  const { figure, motion, playedFor } = standing();
  const shown = () => figure.children[0].getWorldDirection(new Vector3()).x;
  figure.rotation.y = Math.PI / 2;
  const before = shown();
  figure.rotation.y = -Math.PI / 2;
  motion.turnFrom(Math.PI, 0.1);
  expect(shown()).toBeCloseTo(before);
  playedFor(0.2);
  expect(shown()).toBeCloseTo(-before);
});

it("drops the steps left when it leaves, and is soon back in its place", () => {
  const { motion, forward, playedFor } = standing();
  const then = vi.fn();
  motion.go([{ forward: 0.8, seconds: 0.4 }], then);
  playedFor(0.3);
  motion.leave();
  playedFor(0.3);
  expect(forward()).toBeCloseTo(0);
  expect(then).not.toHaveBeenCalled();
});

it("stands at home at once, whatever it was doing", () => {
  const { motion, figure, forward, playedFor } = standing();
  const [body] = figure.children;
  const then = vi.fn();
  motion.turnFrom(1, 0.5);
  motion.go([{ forward: 0.8, seconds: 0.4 }], then);
  motion.struck(true);
  playedFor(0.7);
  motion.standAtHome();
  expect([forward(), motion.forward, body.quaternion.y]).toEqual([0, 0, 0]);
  playedFor(1);
  expect(forward()).toBe(0);
  expect(then).not.toHaveBeenCalled();
  expect(figure.position.toArray()).toEqual([3, 0, 4]);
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
