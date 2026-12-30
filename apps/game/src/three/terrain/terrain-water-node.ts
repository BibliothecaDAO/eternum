import { gust, shade } from "../effects/weather-nodes";
import type Node from "three/src/nodes/core/Node.js";
import {
  color,
  float,
  mix,
  positionViewDirection,
  select,
  smoothstep,
  sqrt,
  step,
  texture,
  transformNormalToView,
  vec2,
  vec3,
} from "three/tsl";

import { atCorners } from "../corner-shading";
import { settledGraphics } from "../render-profile";
import { groundNoise } from "./ground-noise";
import { terrainWaveTile } from "./terrain-detail-tile";
import { FRESH_WATER } from "./terrain-palette";
import { SHORE_ANSWERS } from "./terrain-shore";

export interface WaterAir {
  low: string;
  high: string;
  deep: string;
  power: number;
}

export interface Shore {
  pond?: Node<"float">;
  inland: Node<"float">;
  reach: Node<"float">;
  foam: Node<"float">;
  driesIn: Node<"float">;
}

export interface Pixel {
  across: Node<"vec2">;
  down: Node<"vec2">;
}

export const SEA_SHELF = 0.8;

const WAVE = { seconds: 6.5, rises: 0.3, drawsBack: 0.52, driesIn: 1.1 } as const;
export const BORE_SEEN_FROM = 0.6;
const SHORTEST_TONGUE = 0.2;
const FARTHEST_TONGUE = 1.1;
const MIN_REACH = 1e-4;
const WET_EDGE = 0.03;
const LIP_WIDTH = 0.06;
const BORE_WIDTH = 0.09;
const BORE_TRAVEL = 2 / WAVE.rises;

export const farthestWave = (reach: Node<"float">) => reach.mul(FARTHEST_TONGUE);

export const WAVES_REACH_AT_MOST =
  Math.max(...Object.values(SHORE_ANSWERS).map(({ reach }) => reach)) * FARTHEST_TONGUE;

const glints = (): boolean => settledGraphics()?.profile.shine !== false;

const waveReach = (at: Node<"vec2">, wave: Node<"float">, reach: Node<"float">): Node<"float"> => {
  const strength = groundNoise(at.mul(0.9).add(vec2(wave.mul(3.71), wave.mul(-5.13)))).mul(0.55);
  const tongues = groundNoise(at.mul(3.1).add(vec2(wave.mul(-7.3), wave.mul(2.9)))).mul(0.24);
  return reach.mul(strength.add(tongues).add(0.68).clamp(SHORTEST_TONGUE, FARTHEST_TONGUE));
};

const drawnBackAt = (inland: Node<"float">, reach: Node<"float">): Node<"float"> =>
  sqrt(inland.div(reach.max(MIN_REACH)).oneMinus().max(0))
    .mul(WAVE.drawsBack)
    .add(WAVE.rises);

const reachedBy = (inland: Node<"float">, reach: Node<"float">): Node<"float"> =>
  smoothstep(reach, reach.sub(WET_EDGE), inland).mul(step(MIN_REACH, reach));

export const waveLateness = (at: Node<"vec2">): Node<"float"> =>
  groundNoise(at.mul(0.21))
    .mul(1.5)
    .add(groundNoise(at.mul(0.8).add(7)).mul(0.2));

export function wash(
  at: Node<"vec2">,
  { inland, reach, driesIn, pond }: Shore,
  time: Node<"float">,
  lateness: Node<"float">,
) {
  const waves = time.div(WAVE.seconds).add(lateness).toVar();
  const wave = waves.floor().toVar();
  const passed = waves.sub(wave).toVar();
  const here = waveReach(at, wave, reach).toVar();
  const isSeaward = inland.lessThan(0);
  const beside = waveReach(at, wave.add(select(isSeaward, float(1), float(-1))), reach);

  const rising = passed.div(WAVE.rises).oneMinus();
  const falling = passed.sub(WAVE.rises).div(WAVE.drawsBack);
  const isRising = passed.lessThan(WAVE.rises);
  const away = select(isRising, rising, falling);
  const front = here.mul(away.mul(away).oneMinus().max(0)).toVar();

  const dries = driesIn.mul(WAVE.driesIn);
  const stillWet = (since: Node<"float">) => since.div(dries).oneMinus().clamp(0, 1);
  const arrived = isRising.and(inland.greaterThan(front)).select(float(0), float(1));
  const wetNow = stillWet(passed.sub(drawnBackAt(inland, here)))
    .mul(reachedBy(inland, here))
    .mul(arrived);
  const wetBefore = stillWet(passed.add(1).sub(drawnBackAt(inland, beside))).mul(reachedBy(inland, beside));

  const travel = (distance: Node<"float">) => distance.mul(BORE_TRAVEL).mul(passed.oneMinus());
  const boreAt = travel(beside).negate();
  const farthest = farthestWave(reach);
  const boreEnd = travel(farthest).add(BORE_WIDTH);
  const beyondFoam = farthest.max(Math.max(LIP_WIDTH, WET_EDGE)).max(pond ? boreEnd.mul(pond.oneMinus()) : boreEnd);

  return {
    submerged: inland
      .negate()
      .greaterThanEqual(beyondFoam)
      .and(reach.greaterThanEqual(MIN_REACH / SHORTEST_TONGUE)),
    depth: front
      .mul(smoothstep(-0.5, 0, inland))
      .sub(inland)
      .toVar(),
    wet: wetNow.max(wetBefore),
    drawnBack: smoothstep(WAVE.rises * 0.6, WAVE.rises + WAVE.drawsBack, passed),
    boreAt: pond ? mix(boreAt, -1, pond) : boreAt,
  };
}

const tileAt = (at: Node<"vec2">, scale: number, flow: Node<"vec2">, pixel: Pixel | null): Node<"vec4"> => {
  const tile = texture(terrainWaveTile(), at.mul(scale).add(flow));
  return (pixel ? tile.grad(pixel.across.mul(scale), pixel.down.mul(scale)) : tile) as unknown as Node<"vec4">;
};

const drifting = (time: Node<"float">, x: number, z: number) => vec2(time.mul(x), time.mul(z));

interface FoamOver {
  at: Node<"vec2">;
  time: Node<"float">;
  shore: Shore;
  run: ReturnType<typeof wash>;
  pixel: Pixel;
}

export function foamOf({ at, time, shore, run, pixel }: FoamOver): Node<"float"> {
  const { depth, drawnBack, boreAt } = run;
  const ragged = tileAt(at, 1.9, drifting(time, 0.006, -0.004), pixel).toVar();
  const width = mix(LIP_WIDTH, 0.022, drawnBack);
  const lip = smoothstep(width, 0, depth).mul(smoothstep(0, 0.006, depth));
  const broken = smoothstep(drawnBack.mul(0.55), drawnBack.mul(0.55).add(0.25), ragged.b);
  const lace = smoothstep(0.05, 0.6, ragged.a)
    .mul(smoothstep(0.42, 0.72, ragged.b))
    .mul(smoothstep(shore.reach, shore.reach.mul(0.2), depth))
    .mul(drawnBack.oneMinus())
    .mul(0.4);
  const fromBore = shore.inland.sub(boreAt).abs();
  const bore = smoothstep(BORE_WIDTH, 0, fromBore)
    .mul(smoothstep(BORE_SEEN_FROM, 0.1, boreAt.negate()))
    .mul(smoothstep(0.3, 0.75, ragged.b))
    .mul(step(shore.inland, 0));
  return lip.mul(broken).max(lace).max(bore).mul(shore.foam).clamp(0, 1);
}

const SWELL = [
  { east: 1.45, north: 0.58, pace: 1.05, share: 0.62 },
  { east: -0.63, north: 1.22, pace: 0.83, share: 0.28 },
  { east: 1.96, north: -1.1, pace: 1.31, share: 0.1 },
] as const;

export const swellSlope = (at: Node<"vec2">, time: Node<"float">): Node<"vec2"> =>
  SWELL.map(({ east, north, pace, share }) =>
    vec2(east, north).mul(at.x.mul(east).add(at.y.mul(north)).sub(time.mul(pace)).cos().mul(share)),
  ).reduce((sum, one) => sum.add(one) as typeof sum);

function seaSlope({ at, depth, time, pixel, swell }: Omit<WaterOver, "under" | "bed" | "foam" | "air">): Node<"vec2"> {
  const one = tileAt(at, 0.23, drifting(time, 0.021, 0.013), pixel).rg.sub(0.5);
  const turned = pixel && { across: pixel.across.yx, down: pixel.down.yx };
  const two = tileAt(at.yx, 0.37, drifting(time, -0.017, 0.024), turned);
  return swell.mul(smoothstep(0.1, SEA_SHELF, depth).mul(0.096)).add(
    one
      .add(two.rg.sub(0.5))
      .mul(0.5)
      .mul(smoothstep(0, 0.2, depth).mul(0.8).add(0.2)),
  );
}

function sparkle(at: Node<"vec2">, depth: Node<"float">, time: Node<"float">, pixel: Pixel | null): Node<"vec3"> {
  const crossing = tileAt(at, 1.37, drifting(time, 0.034, 0.021), pixel).a.mul(
    tileAt(at, 1.91, drifting(time, -0.027, 0.038), pixel).a,
  );
  return vec3(0.95, 1, 1)
    .mul(smoothstep(0.66, 0.9, crossing))
    .mul(smoothstep(0.15, 0.7, depth))
    .mul(0.9);
}

const LIFTED_BY = -0.3;
const liftDark = (paint: Node<"vec3">): Node<"vec3"> =>
  paint.mul(
    paint
      .dot(vec3(0.2126, 0.7152, 0.0722))
      .clamp(0.001, 1)
      .pow(LIFTED_BY),
  );

function mirrorOf(air: WaterAir, foam: Node<"float">) {
  const steep = atCorners(
    transformNormalToView(vec3(0, 1, 0))
      .normalize()
      .dot(positionViewDirection),
  ).clamp(0, 1);
  return {
    share: steep.oneMinus().pow(1.7).mul(0.85).add(0.06).mul(air.power).mul(foam.oneMinus()),
    seen: mix(color(air.low), color(air.high), smoothstep(0.06, 0.5, steep)),
  };
}

const OCEAN = { shore: "#74d9cf", shelf: "#2ba7c6", deep: "#1d76a8" };

interface WaterOver {
  pond?: Node<"float">;
  at: Node<"vec2">;
  time: Node<"float">;
  under: Node<"vec3">;
  depth: Node<"float">;
  bed: Node<"float">;
  foam: Node<"float">;
  air: WaterAir | null;
  pixel: Pixel | null;
  swell: Node<"vec2">;
}

export const bedBumps = (at: Node<"vec2">): Node<"float"> => groundNoise(at.mul(1.1));

export const unevenBed = (bumps: Node<"float">, depth: Node<"float">): Node<"float"> =>
  depth.mul(bumps.abs().mul(1.4).add(1)).toVar();

export function waterOver({ at, time, under, depth, bed, foam, air, pixel, swell, pond }: WaterOver) {
  const slope = seaSlope({ at, depth, time, pixel, swell })
    .mul(gust.add(shade.mul(0.7)).mul(1.2).add(1))
    .toVar();
  const normalView = transformNormalToView(vec3(slope.x.negate(), 1, slope.y.negate()).normalize()).normalize();

  const tint = (zone: keyof typeof OCEAN) =>
    pond ? mix(color(OCEAN[zone]), color(FRESH_WATER[zone]), pond) : color(OCEAN[zone]);
  const shelf = mix(tint("shore"), tint("shelf"), smoothstep(0.03, 0.4, bed));
  const sea = mix(shelf, tint("deep"), smoothstep(0.2, SEA_SHELF, bed)) as unknown as Node<"vec3">;
  const cloudy = depth.mul(-9).exp().oneMinus();
  const surface = liftDark(sea);
  const litSurface = pond
    ? surface.add(
        vec3(0.05, 0.09, 0.08)
          .mul(smoothstep(0.12, 0.2, slope.y))
          .mul(smoothstep(0, 0.04, slope.x.abs()).oneMinus())
          .mul(pond),
      )
    : surface;
  const seen = mix(under, litSurface, cloudy);
  const glancing = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(4).mul(cloudy);
  const lit = mix(seen, color("#d4efff"), glancing.mul(0.4)) as unknown as Node<"vec3">;
  const body = air
    ? lit.mul(mix(vec3(1), color(air.deep), cloudy.mul(smoothstep(0, SEA_SHELF, depth)).mul(air.power)))
    : lit;
  const mirror = air && mirrorOf(air, foam);
  const share = mirror ? mirror.share.mul(cloudy) : float(0);
  const glitter = glints() ? sparkle(at, depth, time, pixel).mul(foam.oneMinus()) : vec3(0);

  return {
    cover: smoothstep(0, 0.02, depth),
    albedo: mix(body, vec3(0.92, 0.97, 0.94), foam.mul(0.9)).mul(share.oneMinus()) as unknown as Node<"vec3">,
    glow: mirror ? glitter.add(mirror.seen.mul(share)) : glitter,
    slope,
    roughness: mix(mix(0.26, air ? 0.18 : 0.34, cloudy), 0.78, foam),
  };
}
