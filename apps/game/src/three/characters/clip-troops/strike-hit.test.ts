import { AnimationClip, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from "three";
import { expect, it } from "vitest";

import { strikeHitTime } from "./strike-hit";

const turn = (degrees: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (degrees * Math.PI) / 180);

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
