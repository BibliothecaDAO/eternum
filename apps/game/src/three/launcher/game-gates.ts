import { GAME_MODES, type GameModeName } from "@bibliothecadao/types";
import { Group, Mesh, PerspectiveCamera, type Texture, Vector3 } from "three";
import { uniform } from "three/tsl";

import { type Pose, setCameraToPose, wideEnough } from "./camera-pose";
import { closedGateMaker } from "./closed-gate";
import { fogSeconds, raiseFog } from "./gate-fog";
import { fogBank } from "./fog-shapes";
import { GAME_TITLES } from "./game-marks/drawn-marks";
import { facetedGeometry } from "./game-marks/faceted-piece";
import { markMetal } from "./game-marks/mark-metal";
import type { PlaceScreen } from "./place";
import { StarGate } from "./star-gate";

export type GatesSize = "phone" | "desktop";
type Point = readonly [x: number, y: number, z: number];
type OpenGames = Readonly<Record<GameModeName, boolean>>;

interface Spot {
  at: Point;
  size: number;
  name: { at: Point; wide: number };
  sign: Point;
}

const OVER_THE_SEA = 2.6;
const over = (x: number, y: number, z: number): Point => [x, y + OVER_THE_SEA, z];
const onTheLeft = ({ at, name, sign }: Spot, size: number): Spot => {
  const flip = ([x, y, z]: Point): Point => [-x, y, z];
  return { size, at: flip(at), name: { ...name, at: flip(name.at) }, sign: flip(sign) };
};

const RIGHT = {
  desktop: {
    at: over(8.9, 4.6, 4.6),
    size: 2.9,
    name: { at: over(8.9, 1.95, 5.6), wide: 2.7 },
    sign: over(8.9, 1.2, 5.6),
  },
  phone: {
    at: over(3.05, 9.2, 4.6),
    size: 1.7,
    name: { at: over(3, 7.66, 5.6), wide: 2.1 },
    sign: over(3, 6.9, 5.6),
  },
} as const satisfies Record<GatesSize, Spot>;

const SPOTS: Readonly<Record<GatesSize, Readonly<Record<GameModeName, Spot>>>> = {
  desktop: {
    frontier: {
      at: over(0, 3.2, 4.6),
      size: 10.6,
      name: { at: over(0, -0.55, 7), wide: 5.4 },
      sign: over(0, -1.7, 7.7),
    },
    blitz: onTheLeft(RIGHT.desktop, 3.4),
    eternum: RIGHT.desktop,
  },
  phone: {
    frontier: {
      at: over(0, 3.4, 4.6),
      size: 11.2,
      name: { at: over(0, -0.8, 7), wide: 6 },
      sign: over(0, -2, 7.7),
    },
    blitz: onTheLeft(RIGHT.phone, 2.05),
    eternum: RIGHT.phone,
  },
};

const CLOSED_REACH = { desktop: 2, phone: 1.03 } as const satisfies Record<GatesSize, number>;
const RESTS = {
  desktop: { target: over(0, 1.35, 4.6), distance: 22.6, tilt: 81, turn: 0, fov: 40 },
  phone: { target: over(0, 2.6, 4.6), distance: 23, tilt: 81, turn: 0, fov: 50 },
} as const satisfies Record<GatesSize, Pose>;
const SHORT_PHONE = { from: 830, to: 590, farther: 3.5, lower: 1.4 } as const;
const SEEN_WHOLE = { desktop: 1.42, phone: 0.42 } as const satisfies Record<GatesSize, number>;
const GOES_IN = { waits: 0.95, whenClear: 0.35, lasts: 1.6 } as const;
const BANK = { wide: 3.6, tall: 2.2 } as const;

const throughThe = ({ at: [x, y] }: Spot, { fov }: Pose): Pose => ({
  target: [x, y - 0.75, -4.4],
  distance: 7.2,
  tilt: 84,
  turn: 0,
  fov,
});

const restOn = (size: GatesSize, { height }: PlaceScreen): Pose => {
  const rest = RESTS[size];
  if (size === "desktop") return rest;
  const { from, to, farther, lower } = SHORT_PHONE;
  const share = Math.min(1, Math.max(0, (from - height) / (from - to)));
  const [x, y, z] = rest.target;
  return { ...rest, target: [x, y - lower * share, z], distance: rest.distance + farther * share };
};

export const poseAtTheGates = (size: GatesSize, screen: PlaceScreen): Pose =>
  wideEnough(restOn(size, screen), SEEN_WHOLE[size], screen);

export const poseThroughTheGate = (size: GatesSize, screen: PlaceScreen): Pose =>
  wideEnough(throughThe(SPOTS[size].frontier, RESTS[size]), SEEN_WHOLE[size], screen);

export function gateSignAt(size: GatesSize, game: GameModeName, screen: PlaceScreen): readonly [x: number, y: number] {
  const { width, height } = screen;
  const pose = poseAtTheGates(size, screen);
  const camera = new PerspectiveCamera(pose.fov, width / height);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  const { x, y } = new Vector3(...SPOTS[size][game].sign).project(camera);
  return [((x + 1) / 2) * width, ((1 - y) / 2) * height];
}

const raiseName = (game: GameModeName, { at, wide }: Spot["name"], metal: Mesh["material"]): Mesh => {
  const name = new Mesh(facetedGeometry(GAME_TITLES[game].pieces), metal);
  name.position.set(...at);
  name.scale.setScalar(wide);
  name.rotation.x = -0.1;
  return name;
};

const raiseBankUnder = ({ name, sign }: Spot, bank: Mesh): Mesh => {
  const mesh = bank.clone();
  mesh.position.set(name.at[0], (name.at[1] + sign[1]) / 2 + 0.12, 5.5);
  return mesh;
};

export class GameGates {
  readonly group = new Group();
  private readonly star: StarGate;
  private readonly closed;
  private wasClear = false;

  constructor(private readonly size: GatesSize) {
    const spots = SPOTS[size];
    this.star = new StarGate(spots.frontier.size);
    this.star.group.position.set(...spots.frontier.at);
    const raiseClosedGate = closedGateMaker(CLOSED_REACH[size]);
    this.closed = GAME_MODES.filter((game) => game !== "frontier").map((game) => {
      const { at, size: markSize } = spots[game];
      const gate = raiseClosedGate(game, markSize);
      gate.group.position.set(...at);
      return { game, gate };
    });
    this.group.add(this.star.group, ...this.closed.map(({ gate }) => gate.group));
    const metal = markMetal(uniform(0)).material;
    this.group.add(...GAME_MODES.map((game) => raiseName(game, spots[game].name, metal)));
    if (size === "phone") {
      const bank = raiseFog(fogBank(BANK), { ...BANK, scale: 1.1, glow: 0.2 }).mesh;
      this.group.add(...this.closed.map(({ game }) => raiseBankUnder(spots[game], bank)));
    }
  }

  get shownWhole(): number {
    return this.star.shownWhole;
  }

  get isPictured(): boolean {
    return this.star.isPictured;
  }

  get isThrough(): boolean {
    return this.star.isThrough;
  }

  get isTurning(): boolean {
    return this.star.isTurning;
  }

  get wayIn(): number {
    const passed = this.star.secondsEntered;
    if (passed === null) return 0;
    const share = Math.min(
      1,
      Math.max(0, (passed - (this.wasClear ? GOES_IN.whenClear : GOES_IN.waits)) / GOES_IN.lasts),
    );
    return share * share * (3 - 2 * share);
  }

  tell(open: OpenGames): void {
    for (const { game, gate } of this.closed) gate.open(open[game]);
  }

  turnTo(behind: string | null): void {
    this.star.turnTo(behind);
  }

  show(behind: Texture | null): void {
    this.star.show(behind);
  }

  enter(): void {
    this.wasClear = this.star.isClear;
    this.star.enter();
  }

  stand(): void {
    this.star.stand();
  }

  advance(seconds: number, camera: PerspectiveCamera): void {
    fogSeconds.value += seconds;
    this.star.advance(seconds, camera);
    for (const { gate } of this.closed) gate.advance(seconds);
  }
}
