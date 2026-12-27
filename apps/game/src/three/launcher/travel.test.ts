import { expect, it } from "vitest";

import type { Pose } from "./camera-pose";
import { Travel } from "./travel";

const REST: Pose = { target: [0, 0, 0], distance: 10, tilt: 60, turn: 0, fov: 40 };
const FRAME = 1 / 60;

const play = (travel: Travel, seconds: number): void => {
  for (let frame = 0; frame < Math.round(seconds / FRAME); frame += 1) travel.advance(FRAME);
};

const standing = (motionIsReduced = false): Travel => {
  const travel = new Travel(() => motionIsReduced);
  play(travel, 1);
  return travel;
};

it("closes the mist in a fifth of a second and settles into the next place half a second after the press", () => {
  const travel = standing();
  void travel.leave();
  play(travel, 0.1);
  expect(travel.look.mist).toBeCloseTo(0.5);
  expect(travel.look.words).toBeCloseTo(0);
  expect(travel.poseFrom(REST).distance).toBeCloseTo(9.3);
  expect(travel.poseFrom(REST).turn).toBeCloseTo(0.5);
  play(travel, 0.1 + FRAME);
  expect(travel.isCovered).toBe(true);
  expect(travel.look.mist).toBe(1);
  travel.arrive();
  expect(travel.poseFrom(REST)).toMatchObject({ distance: 13, turn: -4, tilt: 58 });
  play(travel, 0.3 + FRAME);
  expect(travel.rests).toBe(true);
  expect(travel.look).toMatchObject({ mist: 0, words: 1 });
  expect(travel.poseFrom(REST)).toEqual(REST);
});

it("keeps the mist closed and moving for as long as the next place is not ready", () => {
  const travel = standing();
  void travel.leave();
  play(travel, 0.5);
  const before = travel.look;
  play(travel, 5);
  expect(travel.look.mist).toBe(1);
  expect(travel.look.drift - before.drift).toBeCloseTo(5);
});

it("closes the mist again from where it is when another place is pressed while it opens", () => {
  const travel = standing();
  void travel.leave();
  play(travel, 0.25);
  travel.arrive();
  play(travel, 0.1);
  const { mist, words } = travel.look;
  const pose = travel.poseFrom(REST);
  void travel.leave();
  expect(travel.look.mist).toBe(mist);
  expect(travel.look.words).toBe(words);
  expect(travel.poseFrom(REST)).toEqual(pose);
  travel.advance(FRAME);
  expect(travel.look.mist).toBeGreaterThan(mist);
});

it("ends at once when a press asks it to, without skipping a place that is not ready", () => {
  const travel = standing();
  void travel.leave();
  play(travel, 0.05);
  travel.cut();
  expect(travel.isCovered).toBe(true);
  travel.arrive();
  expect(travel.rests).toBe(true);
  void travel.leave();
  play(travel, 0.25);
  travel.arrive();
  expect(travel.rests).toBe(false);
  travel.cut();
  expect(travel.rests).toBe(true);
});

it("fades to the mist and back with a still camera when motion is reduced, the mist standing still", () => {
  const travel = standing(true);
  void travel.leave();
  play(travel, 0.08);
  expect(travel.look.fade).toBeCloseTo(0.5, 1);
  expect(travel.poseFrom(REST)).toEqual(REST);
  play(travel, 5);
  expect(travel.isCovered).toBe(true);
  expect(travel.look).toMatchObject({ mist: 0, fade: 1, drift: 0 });
  travel.arrive();
  play(travel, 0.08);
  expect(travel.look.mist).toBe(0);
  expect(travel.look.fade).toBeCloseTo(0.5, 1);
  expect(travel.poseFrom(REST)).toEqual(REST);
  play(travel, 0.3);
  expect(travel.rests).toBe(true);
});

it("fades with a still camera when motion is reduced and the first place is opened by its address", () => {
  const travel = standing(true);
  travel.cover();
  void travel.leave();
  travel.arrive();
  travel.advance(FRAME);
  expect(travel.look.mist).toBe(0);
  expect(travel.look.fade).toBeGreaterThan(0.8);
  expect(travel.poseFrom(REST)).toEqual(REST);
});

it("opens the first place from close by, and shows its words once the mist has left it", () => {
  const travel = standing();
  travel.open();
  expect(travel.poseFrom(REST).distance).toBeCloseTo(8.6);
  play(travel, 1);
  expect(travel.poseFrom(REST).distance).toBeGreaterThan(9.7);
  expect(travel.look).toMatchObject({ mist: 0, words: 0 });
  play(travel, 1);
  expect(travel.look.words).toBe(1);
  expect(travel.poseFrom(REST)).toEqual(REST);
});

it("opens the first place at once, its words with it, when motion is reduced", () => {
  const travel = standing(true);
  travel.open();
  expect([travel.rests, travel.look.words, travel.poseFrom(REST)]).toEqual([true, 1, REST]);
});

it("never leaves an open match covered, whoever closed the mist over it", () => {
  const travel = new Travel(() => false);
  travel.cover();
  for (let frame = 0; frame < 60; frame += 1) travel.advanceOver(1 / 60);
  expect([travel.rests, travel.look.mist, travel.look.words]).toEqual([true, 0, 1]);
});
