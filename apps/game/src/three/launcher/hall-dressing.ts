import { type BufferGeometry, DoubleSide, Mesh, PlaneGeometry } from "three";
import { color, fract, hash, mix, mx_fractal_noise_float, positionWorld, smoothstep, uv, vec2, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";

export const stainedGlass = (
  wide: number,
  tall: number,
  tones: readonly [string, string, string],
  power: number,
): Mesh => {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide, fog: false });
  const at = uv()
    .mul(vec2(wide * 3.4, tall * 2.6))
    .toVar();
  const slant = vec2(at.x.add(at.y), at.x.sub(at.y)).mul(0.72);
  const cell = slant.floor();
  const within = fract(slant).sub(0.5).abs();
  const lead = smoothstep(0.42, 0.46, within.x.max(within.y));
  const pick = hash(cell.x.mul(17).add(cell.y.mul(59)).add(301));
  const pane = mix(
    mix(color(tones[0]), color(tones[1]), smoothstep(0.3, 0.45, pick)),
    color(tones[2]),
    smoothstep(0.72, 0.8, pick),
  );
  const uneven = mx_fractal_noise_float(vec3(at.mul(1.6), 2), 3)
    .mul(0.35)
    .add(0.9);
  const heart = smoothstep(0.75, 0.05, uv().sub(vec2(0.5, 0.55)).length())
    .mul(0.8)
    .add(0.6);
  material.colorNode = mix(pane.mul(uneven).mul(heart).mul(power), color("#1a120c"), lead);
  return new Mesh(new PlaneGeometry(wide, tall), material);
};

const WEAVES_A_UNIT = 1.1;

const wovenGround = (wide: number, long: number): BufferGeometry => {
  const ground: BufferGeometry = new PlaneGeometry(wide, long);
  const seams = ground.getAttribute("uv");
  for (let index = 0; index < seams.count; index++) seams.setY(index, seams.getY(index) * long * WEAVES_A_UNIT);
  return ground;
};

export const layCarpet = (long = 15.5, wide = 1.8) => {
  const material = new MeshStandardNodeMaterial({ roughness: 0.95 });
  const side = uv().x.sub(0.5).abs();
  const trim = smoothstep(0.4, 0.405, side).mul(smoothstep(0.465, 0.46, side));
  const weave = fract(uv().y);
  const diamond = smoothstep(0.17, 0.15, uv().x.sub(0.5).abs().mul(1.3).add(weave.sub(0.5).abs().mul(0.45)));
  const hollow = smoothstep(0.1, 0.12, uv().x.sub(0.5).abs().mul(1.3).add(weave.sub(0.5).abs().mul(0.45)));
  const nap = mx_fractal_noise_float(positionWorld.mul(9), 2).mul(0.14).add(1);
  const gold = trim.add(diamond.mul(hollow).mul(0.75)).clamp(0, 1);
  material.colorNode = mix(color("#96202c"), color("#e3a83f"), gold).mul(nap);
  material.metalnessNode = gold.mul(0.4);
  const carpet = new Mesh(wovenGround(wide, long), material);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.1, 10.6 - long / 2);
  carpet.receiveShadow = true;
  return carpet;
};
