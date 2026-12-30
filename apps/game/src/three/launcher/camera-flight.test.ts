import { expect, it, vi } from "vitest";

import { runRaceLoop } from "../race/race-backend";
import { CameraFlight, type StopView, type Worn } from "./camera-flight";
import type { Pose } from "./camera-pose";
import { Travel } from "./travel";

const poseAt = (x: number, distance = 10): Pose => ({ target: [x, 0, 0], distance, tilt: 60, turn: 0, fov: 40 });
const FRAME = 1 / 60;

const landOfStops = () => {
  const seen = { worn: {} as Worn, stoodAt: "home", cover: 0, darkest: 0 };
  const views: Record<string, StopView> = {
    home: { rest: poseAt(0) },
    skins: { rest: poseAt(20) },
    shop: { rest: poseAt(-20) },
    games: {
      rest: poseAt(500),
      arriving: [{ pose: poseAt(5), seconds: 1 }],
      door: {
        threshold: poseAt(8, 1),
        within: poseAt(500, 3),
        cover: (share) => {
          seen.cover = share;
          seen.darkest = Math.max(seen.darkest, share);
        },
      },
    },
  };
  const stops = {
    view: (stop: string) => views[stop]!,
    wear: (worn: Worn) => void (seen.worn = worn),
    standAt: (stop: string) => void Object.assign(seen, { stoodAt: stop, worn: { [stop]: 1 } }),
  };
  const travel = new Travel(() => false);
  const go = (from: string, to: string, isReady?: () => boolean) =>
    travel.fly((flight) => flight?.turnedTo(to, isReady) ?? CameraFlight.from(from, to, stops, isReady));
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

it("flies from place to place without a cut, one sky turning into the next", () => {
  const { seen, travel, go, play, untilLanded, pose, restOf } = landOfStops();
  go("skins", "shop");
  play(0.8);
  expect(Object.keys(seen.worn).toSorted()).toEqual(["shop", "skins"]);
  expect(seen.worn.shop! + seen.worn.skins!).toBeCloseTo(1);
  expect([travel.look.mist, travel.look.words]).toEqual([0, 1]);
  const xs = untilLanded();
  const longestStep = Math.max(...xs.slice(1).map((x, index) => Math.abs(x - xs[index]!)));
  expect(longestStep).toBeLessThan(1);
  expect(pose()).toEqual(restOf("shop"));
  expect([seen.stoodAt, seen.worn]).toEqual(["shop", { shop: 1 }]);
});

it("goes through a door under its cover, in and out, and wears what is behind it only once inside", () => {
  const { seen, go, play, untilLanded, pose, restOf } = landOfStops();
  go("home", "games");
  play(1.2);
  expect(seen.worn).toEqual({ home: 1 });
  const xs = untilLanded();
  expect(Math.min(...xs.filter((x) => x > 100))).toBeCloseTo(500);
  expect(seen.darkest).toBeGreaterThan(0.95);
  expect([seen.cover, seen.stoodAt]).toEqual([0, "games"]);
  seen.darkest = 0;
  go("games", "shop");
  play(0.3);
  expect(seen.worn).toEqual({ games: 1 });
  play(0.4);
  expect(seen.worn.games).toBeUndefined();
  untilLanded();
  expect(seen.darkest).toBeGreaterThan(0.95);
  expect(pose()).toEqual(restOf("shop"));
});

it("draws back from a door as fast as it slides away, so it never skims the ground", () => {
  const { travel, go, untilLanded, pose, restOf } = landOfStops();
  go("home", "games");
  untilLanded();
  go("games", "shop");
  const away: { slid: number; back: number }[] = [];
  while (!travel.rests) {
    travel.advance(FRAME);
    const { target, distance } = pose();
    if (target[0] <= 8) away.push({ slid: (8 - target[0]) / 28, back: (distance - 1) / 9 });
  }
  expect(pose()).toEqual(restOf("shop"));
  expect(away.length).toBeGreaterThan(30);
  expect(Math.max(...away.map(({ slid, back }) => slid - back))).toBeLessThan(0.01);
});

it("waits before a door until what is behind it is ready, then goes in with no jump", () => {
  const { seen, travel, go, play, untilLanded, pose, restOf } = landOfStops();
  let isReady = false;
  go("home", "games", () => isReady);
  play(6);
  expect([pose().target[0], pose().distance]).toEqual([expect.closeTo(5, 0), expect.closeTo(10, 0)]);
  expect([travel.rests, seen.cover]).toEqual([false, 0]);
  travel.cut();
  expect([travel.rests, pose().target[0]]).toEqual([false, 5]);
  isReady = true;
  const xs = untilLanded();
  expect(Math.abs(xs[0]! - 5)).toBeLessThan(0.1);
  expect(pose()).toEqual(restOf("games"));
});

it("turns round from where it is when another place is pressed on the way", () => {
  const { seen, travel, go, play, untilLanded, pose } = landOfStops();
  go("home", "skins");
  play(0.8);
  const halfway = pose();
  const worn = seen.worn;
  go("home", "home");
  expect(pose().target[0]).toBeCloseTo(halfway.target[0]);
  travel.advance(FRAME);
  expect(seen.worn.skins).toBeCloseTo(worn.skins!, 1);
  untilLanded();
  expect(seen.stoodAt).toBe("home");
});

it("lands at once when it is cut, its door uncovered", () => {
  const { seen, travel, go, play, pose, restOf } = landOfStops();
  go("home", "games");
  play(1.2);
  travel.cut();
  expect([travel.rests, seen.stoodAt, seen.cover]).toEqual([true, "games", 0]);
  expect(pose()).toEqual(restOf("games"));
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

it("flies at the same pace at ten frames per second without jumping past a door on a stall", () => {
  const { go, travel, seen, pose, restOf } = landOfStops();
  let tick: FrameRequestCallback;
  const frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((next) => {
    tick = next;
    return 1;
  });
  const stop = runRaceLoop((_, elapsed) => travel.advance(elapsed));
  try {
    go("home", "games");
    for (let time = 100; time <= 1100; time += 100) tick!(time);
    expect(pose().target[0]).toBeCloseTo(5);
    tick!(3000);
    expect(pose().target[0]).toBeGreaterThan(5);
    expect(pose().target[0]).toBeLessThan(8);
    for (let time = 3100; time <= 4000; time += 100) tick!(time);
    expect(travel.rests).toBe(false);
    tick!(4100);
    expect(seen.stoodAt).toBe("games");
    expect(pose()).toEqual(restOf("games"));
  } finally {
    stop();
    frame.mockRestore();
  }
});
