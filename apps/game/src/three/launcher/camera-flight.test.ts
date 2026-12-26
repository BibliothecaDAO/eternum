import { expect, it } from "vitest";

import { CameraFlight, type StopView } from "./camera-flight";
import type { Pose } from "./camera-pose";
import { Travel } from "./travel";

const poseAt = (x: number, distance = 10): Pose => ({ target: [x, 0, 0], distance, tilt: 60, turn: 0, fov: 40 });
const FRAME = 1 / 60;

const landOfStops = () => {
  const seen = { shown: ["home"] as readonly string[], stoodAt: "home" };
  const views: Record<string, StopView> = {
    home: { rest: poseAt(0) },
    skins: { rest: poseAt(20) },
    shop: { rest: poseAt(-20) },
  };
  const stops = {
    view: (stop: string) => views[stop]!,
    show: (shown: readonly string[]) => void (seen.shown = shown),
    standAt: (stop: string) => void Object.assign(seen, { stoodAt: stop, shown: [stop] }),
  };
  const travel = new Travel(() => false);
  const go = (from: string, to: string) =>
    travel.fly((flight) => flight?.turnedTo(to) ?? CameraFlight.from(from, to, stops));
  const play = (seconds: number) => {
    for (let frame = 0; frame < Math.round(seconds / FRAME); frame += 1) travel.advance(FRAME);
  };
  const pose = () => travel.poseFrom(views[seen.stoodAt]!.rest);
  const untilLanded = () => {
    const xs: number[] = [];
    while (!travel.rests && xs.length < 1000) {
      travel.advance(FRAME);
      xs.push(pose().target[0]);
    }
    return xs;
  };
  return { seen, travel, go, play, untilLanded, pose, restOf: (stop: string) => views[stop]!.rest };
};

it("flies from place to place without a cut, what stands at both ends in sight on the way", () => {
  const { seen, travel, go, play, untilLanded, pose, restOf } = landOfStops();
  go("skins", "shop");
  play(0.8);
  expect(seen.shown.toSorted()).toEqual(["shop", "skins"]);
  expect([travel.look.mist, travel.look.words]).toEqual([0, 1]);
  const xs = untilLanded();
  const longestStep = Math.max(...xs.slice(1).map((x, index) => Math.abs(x - xs[index]!)));
  expect(longestStep).toBeLessThan(1);
  expect(pose()).toEqual(restOf("shop"));
  expect([seen.stoodAt, seen.shown]).toEqual(["shop", ["shop"]]);
});

it("turns round from where it is when another place is pressed on the way", () => {
  const { seen, travel, go, play, untilLanded, pose } = landOfStops();
  go("home", "skins");
  play(0.8);
  const halfway = pose();
  go("home", "home");
  expect(pose().target[0]).toBeCloseTo(halfway.target[0]);
  travel.advance(FRAME);
  expect(seen.shown.toSorted()).toEqual(["home", "skins"]);
  untilLanded();
  expect([seen.stoodAt, seen.shown]).toEqual(["home", ["home"]]);
});

it("lands at once when it is cut", () => {
  const { seen, travel, go, play, pose, restOf } = landOfStops();
  go("home", "skins");
  play(0.8);
  travel.cut();
  expect([travel.rests, seen.stoodAt]).toEqual([true, "skins"]);
  expect(pose()).toEqual(restOf("skins"));
});

it("closes the mist from where the camera is when the way leads to another land", () => {
  const { seen, travel, go, play, pose } = landOfStops();
  go("home", "skins");
  play(0.8);
  const { target } = pose();
  void travel.leave();
  expect(pose().target).toEqual(target);
  play(0.25);
  expect([travel.isCovered, seen.stoodAt]).toEqual([true, "skins"]);
});

it.each(["opens", "arrives"])(
  "flies on from where the camera, the mist and the words are while Home still %s",
  (stage) => {
    const { travel, go, play, untilLanded, pose, restOf } = landOfStops();
    if (stage === "opens") travel.open();
    else {
      travel.cover();
      travel.arrive();
    }
    play(0.2);
    const before = { pose: pose(), look: travel.look };
    go("home", "skins");
    for (const part of ["distance", "tilt", "turn"] as const) expect(pose()[part]).toBeCloseTo(before.pose[part]);
    expect(travel.look).toEqual(before.look);
    untilLanded();
    expect([pose(), travel.look.mist, travel.look.words]).toEqual([restOf("skins"), 0, 1]);
  },
);
