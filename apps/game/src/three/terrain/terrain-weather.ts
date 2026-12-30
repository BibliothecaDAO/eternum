import { settledGraphics } from "../render-profile";
import type Node from "three/src/nodes/core/Node.js";
import { Fn, If, positionWorld, hash, float, mix, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { unbounded, pollen, frost, wave, weatherTime, passage, rain, snow, shade } from "../effects/weather-nodes";
import { stepsToTheDark } from "./map-rings";
import { groundNoise } from "./ground-noise";
import { terrainDetailTile } from "./terrain-detail-tile";

function pollenGlow(at: Node<"vec2">, eddy: Node<"float">) {
  const flight = at
    .mul(4)
    .add(vec2(weatherTime.mul(0.24).add(eddy), weatherTime.mul(0.4).add(at.x.mul(0.73).sin().mul(0.48))));
  const cell = flight.floor().add(512).dot(vec2(1, 1024));
  const seed = hash(cell).toVar();
  const angle = weatherTime.mul(seed.add(0.4)).add(seed.mul(40));
  const offset = vec2(hash(cell.add(29)), hash(cell.add(57)))
    .sub(0.5)
    .mul(0.62);
  const drift = vec2(angle.sin(), angle.mul(0.7).cos()).mul(0.08);
  const xy = flight.fract().sub(0.5).sub(offset).sub(drift);
  const d = xy.dot(xy).div(hash(cell.add(91)).mul(0.85).add(0.2));
  return smoothstep(0.001, 0.008, d)
    .oneMinus()
    .add(smoothstep(0, 0.022, d).oneMinus().mul(0.21))
    .mul(smoothstep(0.64, 0.87, seed));
}

export const depthAir = Fn(([lit, quiet]: [Node<"vec3">, Node<"float">]) => {
  const color = lit.toVar();
  If(pollen.add(frost).greaterThan(0), () => {
    If(stepsToTheDark(positionWorld.xz).lessThan(0), () => {
      const air = layerWeather(quiet);
      color.assign(lit.mul(air.tint).add(air.glow));
    });
  });
  return color;
});

function layerWeather(quiet: Node<"float">) {
  const { at, drift, front } = wave();
  const pool = groundNoise(drift.mul(0.34))
    .mul(0.72)
    .add(groundNoise(drift.mul(1.23)).mul(0.28))
    .toVar();
  const bank = smoothstep(-0.32, 0.42, pool);
  const fine = groundNoise(at.mul(4.4)).toVar();
  const detail = texture(terrainDetailTile(), at.mul(0.084).add(fine.mul(0.004))).level(float(0));
  const veins = smoothstep(0.04, 0.54, detail.r).oneMinus();
  const ribbons = at.y.add(at.x.mul(0.37)).add(pool.mul(1.45)).mul(2.2).sin().mul(0.5).add(0.5);
  const blush = vec3(0.53, 0.28, 0.12).mul(bank.mul(0.74).add(0.12));
  const nectar = vec3(0.55, 0.43, 0.18).mul(ribbons.mul(bank).mul(0.78));
  const bloom = front.mul(pollen).mul(0.67).mul(quiet.mul(0.94).oneMinus());
  const glow = blush
    .add(nectar)
    .add(vec3(1, 0.88, 0.5).mul(pollenGlow(at, pool)))
    .mul(bloom);
  const fog = bank.mul(0.74).add(ribbons.mul(0.28)).add(fine.mul(0.09)).clamp(0, 1);
  const ice = front.mul(frost);
  const white = vec3(0.66, 0.83, 0.88)
    .mul(fog.mul(0.67).add(veins.mul(0.17)))
    .mul(ice);
  return { tint: mix(mix(vec3(1), vec3(0.71, 0.55, 0.49), bloom), vec3(0.6, 0.79, 0.87), ice), glow: glow.add(white) };
}

export function cloudShadow() {
  const { at, safe } = wave();
  const course = passage.mul(35);
  const drift = at.sub(vec2(course, course.mul(0.12)));
  const cloud =
    settledGraphics()?.preferences.quality === "low"
      ? drift.y.mul(0.8).sin()
      : groundNoise(drift.mul(0.34))
          .mul(1.42)
          .add(groundNoise(drift.mul(0.86)).mul(0.46));
  const edge = drift.x.add(drift.y.mul(0.42)).add(cloud);
  return mix(smoothstep(5.4, 6.65, edge.abs()).oneMinus().mul(safe), 1, unbounded);
}

const wetShadow = Fn(() => {
  const shadow = float(0).toVar();
  const glint = float(0).toVar();
  If(shade.greaterThan(0), () => {
    shadow.assign(cloudShadow());
  });
  if (settledGraphics()?.preferences.quality !== "low") {
    If(rain.greaterThan(0), () => {
      const { at } = wave();
      const pools = groundNoise(at.mul(vec2(1.22, 1.77))).add(groundNoise(at.mul(4.5)).mul(0.26));
      glint.assign(smoothstep(0.43, 0.64, pools).mul(shadow).mul(rain));
    });
  }
  return vec2(shadow, glint);
});
export function surfaceAir() {
  const { at, safe } = wave();
  const sample = wetShadow().toVar();
  const shadow = sample.x;
  const sun = smoothstep(-3, 4, passage.mul(35).sub(at.x)).mul(shadow.oneMinus()).mul(shade).mul(safe);
  const wet = shadow.mul(rain);
  const tint = vec3(1)
    .sub(vec3(0.59, 0.43, 0.22).mul(shadow).mul(shade))
    .add(vec3(0.34, 0.21, 0.08).mul(sun));
  const powder = vec3(0.4, 0.51, 0.58).mul(shadow).mul(snow);
  if (settledGraphics()?.preferences.quality === "low") return { tint, glow: powder, wet: wet.mul(0.35) };
  const glint = sample.y;
  return { tint, glow: powder.add(vec3(0.09, 0.17, 0.23).mul(glint)), wet: wet.mul(0.35).add(glint.mul(0.58)) };
}
