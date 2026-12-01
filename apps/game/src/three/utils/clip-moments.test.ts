import { AnimationClip, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from "three";
import { expect, it } from "vitest";

import { fallLandsTime, strikeHitTime } from "./clip-moments";

const turn = (degrees: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (degrees * Math.PI) / 180);
const hipsAt = (heights: number[]) => heights.flatMap((height) => [0, height, 0]);

it("hits where the striking hand turns fastest, and at the clip's end when no hand is animated", () => {
  const swing = [0, 10, 100, 110].map(turn).flatMap((quaternion) => quaternion.toArray());
  const strike = new AnimationClip("attack", 0.3, [
    new QuaternionKeyframeTrack("mixamorigRightHand.quaternion", [0, 0.1, 0.2, 0.3], swing),
  ]);
  expect(strikeHitTime(strike)).toBeCloseTo(0.15);
  const still = new AnimationClip("attack", 0.8, [
    new VectorKeyframeTrack("mixamorigHips.position", [0, 0.8], [0, 0, 0, 0, 1, 0]),
  ]);
  expect(strikeHitTime(still)).toBe(0.8);
});

it("lands a fall when the hips first come within a tenth of their drop from where they rest, before the clip ends", () => {
  const fall = new AnimationClip("death", 4, [
    new VectorKeyframeTrack("mixamorigHips.position", [0, 1, 2, 3, 4], hipsAt([48, 50, 30, 13.5, 13.9])),
  ]);
  expect(fallLandsTime(fall)).toBe(3);
  const unrigged = new AnimationClip("death", 2.5, []);
  expect(fallLandsTime(unrigged)).toBe(2.5);
});
