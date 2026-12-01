import { Quaternion, type AnimationClip } from "three";

const STRIKING_TRACK = /RightHand\.quaternion$/;
const measured = new WeakMap<AnimationClip, number>();

export const strikeHitTime = (clip: AnimationClip): number => {
  const known = measured.get(clip);
  if (known !== undefined) return known;
  const track = clip.tracks.find((candidate) => STRIKING_TRACK.test(candidate.name));
  const hit = track ? fastestTurn(track.times, track.values) : clip.duration;
  measured.set(clip, hit);
  return hit;
};

const fastestTurn = (times: ArrayLike<number>, values: ArrayLike<number>): number => {
  const before = new Quaternion();
  const after = new Quaternion();
  let fastest = -1;
  let at = 0;
  for (let index = 1; index < times.length; index++) {
    before.fromArray(values as number[], (index - 1) * 4);
    after.fromArray(values as number[], index * 4);
    const speed = before.angleTo(after) / (times[index] - times[index - 1]);
    if (speed > fastest) {
      fastest = speed;
      at = (times[index] + times[index - 1]) / 2;
    }
  }
  return at;
};
