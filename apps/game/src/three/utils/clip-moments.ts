import { Quaternion, type AnimationClip, type KeyframeTrack } from "three";

const STRIKING_LIMBS = /(Left|Right)(Arm|ForeArm|Hand)\.quaternion$/;
const FALLING_HIPS = /Hips\.position$/;
const LANDED_SHARE_OF_DROP = 0.1;
const strikeHits = new WeakMap<AnimationClip, number>();
const fallLandings = new WeakMap<AnimationClip, number>();

export const strikeHitTime = (clip: AnimationClip): number =>
  measuredOnce(strikeHits, clip, STRIKING_LIMBS, fastestTurn);

export const fallLandsTime = (clip: AnimationClip): number =>
  measuredOnce(fallLandings, clip, FALLING_HIPS, ([hips]) => firstRestingHeight(hips));

const measuredOnce = (
  known: WeakMap<AnimationClip, number>,
  clip: AnimationClip,
  trackName: RegExp,
  measure: (tracks: KeyframeTrack[]) => number,
): number => {
  const measured = known.get(clip);
  if (measured !== undefined) return measured;
  const tracks = clip.tracks.filter((candidate) => trackName.test(candidate.name));
  const moment = tracks.length > 0 ? measure(tracks) : clip.duration;
  known.set(clip, moment);
  return moment;
};

const fastestTurn = (tracks: KeyframeTrack[]): number => {
  const before = new Quaternion();
  const after = new Quaternion();
  let fastest = -1;
  let at = 0;
  for (const { times, values } of tracks) {
    for (let index = 1; index < times.length; index++) {
      before.fromArray(values as unknown as number[], (index - 1) * 4);
      after.fromArray(values as unknown as number[], index * 4);
      const speed = before.angleTo(after) / (times[index] - times[index - 1]);
      if (speed > fastest) {
        fastest = speed;
        at = (times[index] + times[index - 1]) / 2;
      }
    }
  }
  return at;
};

const firstRestingHeight = ({ times, values }: KeyframeTrack): number => {
  const height = (index: number) => values[index * 3 + 1];
  const rest = height(times.length - 1);
  let highest = rest;
  for (let index = 0; index < times.length; index++) highest = Math.max(highest, height(index));
  const landed = rest + (highest - rest) * LANDED_SHARE_OF_DROP;
  for (let index = 0; index < times.length; index++) if (height(index) <= landed) return times[index];
  return times[times.length - 1];
};
