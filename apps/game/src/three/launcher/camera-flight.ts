import type { Pose } from "./camera-pose";

interface Leg {
  pose: Pose;
  seconds: number;
}

export interface Door {
  threshold: Pose;
  within: Pose;
  cover(share: number): void;
}

export interface StopView {
  rest: Pose;
  arriving?: readonly Leg[];
  door?: Door;
}

export type Worn = Readonly<Record<string, number>>;

export interface Stops {
  view(stop: string): StopView;
  wear(worn: Worn): void;
  standAt(stop: string): void;
}

interface Stretch {
  start: Pose;
  legs: readonly Leg[];
  seconds: number;
  wornFrom: Worn;
  wornTo: Worn;
  behind: string | null;
  waitsAt: number | null;
}

type IsReady = () => boolean;

export const OUTSIDE = "home";

const MOVES_IN = 1.2;
const ENTERS_IN = 0.4;
const ARRIVES_IN = 0.8;
const LEAVES_IN = 0.5;
const PACE = { slowsOver: 0.2, picksUpIn: 0.3 } as const;
const COVER = { rises: 0.3, falls: 0.5 } as const;

const clamped = (share: number): number => Math.min(1, Math.max(0, share));
const smooth = (share: number): number => share * share * (3 - 2 * share);
const only = (stop: string): Worn => ({ [stop]: 1 });

const wornBetween = (from: Worn, to: Worn, share: number): Worn =>
  Object.fromEntries(
    Object.keys({ ...from, ...to })
      .map((stop) => [stop, (from[stop] ?? 0) * (1 - share) + (to[stop] ?? 0) * share] as const)
      .filter(([, weight]) => weight > 0),
  );

const slopeAt = (points: readonly number[], times: readonly number[], point: number): number =>
  point === 0 || point === points.length - 1
    ? 0
    : (points[point + 1]! - points[point - 1]!) / (times[point + 1]! - times[point - 1]!);

const throughPoints = (points: readonly number[], times: readonly number[], at: number): number => {
  const next = times.findIndex((time) => time > at);
  if (next === -1) return points.at(-1)!;
  const index = Math.max(0, next - 1);
  const lasts = times[index + 1]! - times[index]!;
  const share = clamped((at - times[index]!) / lasts);
  const [square, cube] = [share ** 2, share ** 3];
  return (
    (2 * cube - 3 * square + 1) * points[index]! +
    (cube - 2 * square + share) * lasts * slopeAt(points, times, index) +
    (3 * square - 2 * cube) * points[index + 1]! +
    (cube - square) * lasts * slopeAt(points, times, index + 1)
  );
};

const poseAlong = (poses: readonly Pose[], times: readonly number[], at: number): Pose => {
  const along = (read: (pose: Pose) => number) => throughPoints(poses.map(read), times, at);
  const drawsBack = poses.at(-1)!.distance > poses[0]!.distance;
  return {
    target: [along(({ target }) => target[0]), along(({ target }) => target[1]), along(({ target }) => target[2])],
    distance: drawsBack ? along(({ distance }) => distance) : Math.exp(along(({ distance }) => Math.log(distance))),
    tilt: along(({ tilt }) => tilt),
    turn: along(({ turn }) => turn),
    fov: along(({ fov }) => fov),
  };
};

const secondsOf = (legs: readonly Leg[]): number => legs.reduce((sum, { seconds }) => sum + seconds, 0);

const stretch = (
  start: Pose,
  legs: readonly Leg[],
  wornFrom: Worn,
  wornTo: Worn,
  behind: string | null,
  waitsAt: number | null = null,
): Stretch => ({ start, legs, seconds: secondsOf(legs), wornFrom, wornTo, behind, waitsAt });

interface Departure {
  pose: Pose;
  worn: Worn;
  behind: string | null;
}

const planFlight = (from: Departure, to: string, stops: Stops): Stretch[] => {
  const { rest, arriving = [], door } = stops.view(to);
  const [here, there] = [from.worn, only(to)];
  if (door && from.behind === to) return [stretch(from.pose, [{ pose: rest, seconds: ARRIVES_IN }], here, there, to)];
  const left = from.behind === null ? undefined : stops.view(from.behind).door;
  const leaving = left
    ? [stretch(from.pose, [{ pose: left.within, seconds: LEAVES_IN }], here, here, from.behind)]
    : [];
  const [start, worn] = left ? [left.threshold, only(OUTSIDE)] : [from.pose, here];
  const waitsAt = arriving.length > 0 ? secondsOf(arriving) : null;
  const last = waitsAt === null ? MOVES_IN : ENTERS_IN;
  if (!door)
    return [...leaving, stretch(start, [...arriving, { pose: rest, seconds: last }], worn, there, null, waitsAt)];
  const entering = [...arriving, { pose: door.threshold, seconds: ENTERS_IN }];
  return [
    ...leaving,
    stretch(start, entering, worn, only(OUTSIDE), null, waitsAt),
    stretch(door.within, [{ pose: rest, seconds: ARRIVES_IN }], there, there, to),
  ];
};

export class CameraFlight {
  private readonly stretches: readonly Stretch[];
  private index = 0;
  private seconds = 0;
  private pace = 1;

  constructor(
    from: Departure,
    readonly to: string,
    private readonly stops: Stops,
    private readonly isReady: IsReady = () => true,
  ) {
    this.stretches = planFlight(from, to, stops);
  }

  static from(stop: string, to: string, stops: Stops, isReady?: IsReady): CameraFlight {
    const { rest, door } = stops.view(stop);
    return new CameraFlight({ pose: rest, worn: only(stop), behind: door ? stop : null }, to, stops, isReady);
  }

  turnedTo(to: string, isReady?: IsReady): CameraFlight {
    this.coverDoors(0);
    const { stops, current } = this;
    return new CameraFlight({ pose: this.pose, worn: this.worn, behind: current.behind }, to, stops, isReady);
  }

  get hasLanded(): boolean {
    return this.index === this.stretches.length - 1 && this.seconds >= this.current.seconds;
  }

  advance(seconds: number): void {
    this.seconds += seconds * this.paceAfter(seconds);
    while (this.seconds >= this.current.seconds && this.index < this.stretches.length - 1) {
      this.seconds -= this.current.seconds;
      this.index += 1;
    }
    if (this.hasLanded) return this.land();
    this.stops.wear(this.worn);
    this.coverDoors();
  }

  hurry(): void {
    const waits = this.isReady() ? -1 : this.stretches.findIndex(({ waitsAt }) => waitsAt !== null);
    if (waits < this.index) return this.land();
    this.index = waits;
    this.seconds = this.current.waitsAt!;
    this.pace = 0;
    this.stops.wear(this.worn);
    this.coverDoors();
  }

  land(): void {
    this.coverDoors(0);
    this.index = this.stretches.length - 1;
    this.seconds = this.current.seconds;
    this.stops.standAt(this.to);
  }

  get pose(): Pose {
    const isLast = this.index === this.stretches.length - 1;
    return this.poseTowards(isLast ? this.stops.view(this.to).rest : this.current.legs.at(-1)!.pose);
  }

  private paceAfter(seconds: number): number {
    const { waitsAt } = this.current;
    const left = waitsAt === null || this.isReady() ? null : waitsAt - this.seconds;
    this.pace =
      left === null
        ? Math.min(1, this.pace + seconds / PACE.picksUpIn)
        : Math.min(this.pace, Math.max(0, left / PACE.slowsOver));
    return this.pace;
  }

  private get current(): Stretch {
    return this.stretches[this.index]!;
  }

  private get worn(): Worn {
    const { wornFrom, wornTo, seconds } = this.current;
    return wornBetween(wornFrom, wornTo, smooth(clamped(this.seconds / seconds)));
  }

  private poseTowards(end: Pose): Pose {
    const { start, legs } = this.current;
    const poses = [start, ...legs.slice(0, -1).map(({ pose }) => pose), end];
    const times = legs.reduce<number[]>((sums, { seconds }) => [...sums, sums.at(-1)! + seconds], [0]);
    return poseAlong(poses, times, this.seconds);
  }

  private get covered(): number {
    const nears = this.index < this.stretches.length - 1 ? 1 - (this.current.seconds - this.seconds) / COVER.rises : 0;
    const leaves = this.index > 0 ? 1 - this.seconds / COVER.falls : 0;
    return smooth(clamped(Math.max(nears, leaves)));
  }

  private coverDoors(share = this.covered): void {
    for (const stop of new Set(this.stretches.map(({ behind }) => behind)))
      if (stop !== null) this.stops.view(stop).door?.cover(share);
  }
}
