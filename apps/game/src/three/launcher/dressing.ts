import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Sphere,
  Vector2,
  Vector3,
} from "three";
import {
  attribute,
  cameraPosition,
  color,
  float,
  hash,
  instanceIndex,
  mix,
  mx_fractal_noise_float,
  negateOnBackSide,
  positionLocal,
  positionWorld,
  smoothstep,
  texture,
  time,
  transformNormalToView,
  uniform,
  uv,
  vec2,
  vec3,
  sin,
} from "three/tsl";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, SpriteNodeMaterial, type Node } from "three/webgpu";

import { atCorners } from "@/three/corner-shading";
import { settledGraphics } from "@/three/render-profile";
import { groundFractalNoise, groundNoiseAt } from "@/three/terrain/ground-noise";
import type { TerrainPropView } from "@/three/terrain/terrain-prop-view";
import { queueInstanceUpdate } from "@/three/utils/instance-update-ranges";
import { tint } from "@/three/utils/tint";

const random = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

const LIGHT_BLADE_WIDTH = 1.35;

const tuftGeometry = (blades: number, height: number, spread: number, light: boolean) => {
  const next = random(91);
  const positions: number[] = [];
  const tips: number[] = [];
  for (let blade = 0; blade < blades; blade++) {
    const turn = next() * Math.PI * 2;
    const out = next() * spread;
    const [x, z] = [Math.cos(turn) * out, Math.sin(turn) * out];
    const facing = next() * Math.PI;
    const wide = height * (0.035 + next() * 0.035) * (light ? LIGHT_BLADE_WIDTH : 1);
    const tall = height * (0.55 + next() * 0.6);
    const lean = tall * (0.15 + next() * 0.35);
    const [sx, sz] = [Math.cos(facing) * wide, Math.sin(facing) * wide];
    const [lx, lz] = [Math.cos(turn) * lean, Math.sin(turn) * lean];
    const base = [
      [x - sx, 0, z - sz],
      [x + sx, 0, z + sz],
    ] as const;
    const top = [x + lx, tall, z + lz] as const;
    if (light) {
      positions.push(...base[0], ...base[1], ...top);
      tips.push(0, 0, 1);
      continue;
    }
    const middle = [
      [x + lx * 0.35 - sx * 0.7, tall * 0.55, z + lz * 0.35 - sz * 0.7],
      [x + lx * 0.35 + sx * 0.7, tall * 0.55, z + lz * 0.35 + sz * 0.7],
    ] as const;
    positions.push(...base[0], ...base[1], ...middle[1]);
    positions.push(...base[0], ...middle[1], ...middle[0]);
    positions.push(...middle[0], ...middle[1], ...top);
    tips.push(0, 0, 0.55, 0, 0.55, 0.55, 0.55, 0.55, 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("tip", new Float32BufferAttribute(tips, 1));
  return geometry;
};

export interface MeadowLook {
  root: string;
  tip: string;
  dry: string;
  height: number;
  shine: number;
}
export type Sample = (x: number, z: number) => number | null;

export function growMeadow(
  centre: readonly [number, number],
  radius: number,
  count: number,
  look: MeadowLook,
  heightAt: Sample,
  toSun: Vector3,
  light = false,
): Meadow {
  const next = random(7);
  const material = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.9 });
  const tip = attribute<"float">("tip", "float");
  const tuft = attribute<"float">("tuft", "float");
  const sway = sin(time.mul(1.6).add(positionWorld.x.mul(0.5)).add(positionWorld.z.mul(0.35)))
    .mul(0.6)
    .add(sin(time.mul(3.1).add(tuft.mul(1.7))).mul(0.25));
  material.positionNode = positionLocal.add(vec3(sway.mul(tip.mul(tip)).mul(uniform(look.height * 0.28)), 0, 0));
  const patch = smoothstep(-0.1, 0.5, mx_fractal_noise_float(positionWorld.xz.mul(0.35), 2));
  const ripeness = light ? attribute<"float">("ripeness", "float") : patch.mul(0.75).add(hash(tuft).mul(0.25));
  const ripe = mix(tint(look.tip), tint(look.dry), ripeness);
  const tone = mix(tint(look.root), ripe, tip);
  material.colorNode = tone;
  const away = positionWorld.sub(cameraPosition).normalize();
  const through = away.dot(uniform(toSun.clone())).max(0).pow(3);
  material.emissiveNode = atCorners(ripe.mul(through.mul(uniform(look.shine)))).mul(tip.mul(tip));
  material.normalNode = negateOnBackSide(transformNormalToView(vec3(0, 1, 0)));
  const spots: Matrix4[] = [];
  for (let tries = 0; tries < count * 4 && spots.length < count; tries++) {
    const turn = next() * Math.PI * 2;
    const out = Math.sqrt(next()) * radius;
    const [x, z] = [centre[0] + Math.cos(turn) * out, centre[1] + Math.sin(turn) * out];
    const y = heightAt(x, z);
    if (y === null) continue;
    const size = 0.65 + next() * 0.75;
    spots.push(
      new Matrix4().compose(
        new Vector3(x, y - 0.01, z),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), next() * Math.PI * 2),
        new Vector3(size, size * (0.75 + next() * 0.5), size),
      ),
    );
  }
  return new Meadow(tuftGeometry(9, look.height, look.height * 0.8, light), material, spots, look.height * 2, light);
}

const ripenessAt = (x: number, z: number, own: number): number => {
  const patch = groundNoiseAt(x * 0.35, z * 0.35) + groundNoiseAt(x * 0.7, z * 0.7) * 0.5;
  return MathUtils.smoothstep(patch, -0.1, 0.5) * 0.75 + own * 0.25;
};

const FULL_GRASS_WITHIN = 14;

class Meadow extends InstancedMesh {
  private readonly tufts: InstancedBufferAttribute;
  private readonly ripeness: readonly number[];
  private readonly ripenesses: InstancedBufferAttribute;

  constructor(
    geometry: BufferGeometry,
    material: MeshStandardNodeMaterial,
    private readonly spots: readonly Matrix4[],
    private readonly tuftRadius: number,
    private readonly light: boolean,
  ) {
    super(geometry, material, spots.length);
    this.tufts = new InstancedBufferAttribute(new Float32Array(spots.length), 1);
    geometry.setAttribute("tuft", this.tufts);
    const own = random(23);
    this.ripeness = spots.map(({ elements }) => (light ? ripenessAt(elements[12]!, elements[14]!, own()) : 0));
    this.ripenesses = new InstancedBufferAttribute(new Float32Array(spots.length), 1);
    if (light) geometry.setAttribute("ripeness", this.ripenesses);
    this.receiveShadow = true;
    this.frustumCulled = false;
    this.name = "Meadow";
    this.plant(() => true);
  }

  drawSeenFrom(view: TerrainPropView): void {
    this.plant(
      ([x, y, z], tuft) =>
        view.shows(x, y, z, this.tuftRadius) && !(this.light && this.isThinnedOut(tuft, view.distanceTo(x, y, z))),
    );
  }

  private isThinnedOut(tuft: number, distance: number): boolean {
    return tuft / this.spots.length >= (FULL_GRASS_WITHIN / distance) ** 2;
  }

  private plant(isDrawn: (at: readonly [number, number, number], tuft: number) => boolean): void {
    this.count = 0;
    this.spots.forEach((spot, tuft) => {
      const [x, y, z] = spot.elements.slice(12) as [number, number, number];
      if (!isDrawn([x, y, z], tuft)) return;
      this.setMatrixAt(this.count, spot);
      this.tufts.setX(this.count, tuft);
      this.ripenesses.setX(this.count, this.ripeness[tuft]!);
      this.count += 1;
    });
    queueInstanceUpdate(this.instanceMatrix, 0, this.count);
    queueInstanceUpdate(this.tufts, 0, this.count);
    queueInstanceUpdate(this.ripenesses, 0, this.count);
  }
}

export function floatMotes(
  centre: Vector3,
  size: Vector3,
  count: number,
  look: { color: string; power: number; size: number; rise: number; flicker: number },
) {
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  const seed = float(instanceIndex);
  const [a, b, c, d] = [0, 1, 2, 3].map((salt) => hash(seed.add(salt * 917)));
  const reach = uniform(size.clone());
  const flicker = uniform(look.flicker);
  const drift = time.mul(uniform(look.rise)).mul(c!.mul(0.6).add(0.7));
  const at = vec3(
    a!
      .sub(0.5)
      .mul(reach.x)
      .add(sin(time.mul(0.5).add(d!.mul(40))).mul(0.3)),
    b!.add(drift).fract().mul(reach.y),
    c!
      .sub(0.5)
      .mul(reach.z)
      .add(sin(time.mul(0.37).add(a!.mul(40))).mul(0.3)),
  );
  material.positionNode = at.add(uniform(centre.clone())) as never;
  material.scaleNode = d!.mul(0.8).add(0.35).mul(uniform(look.size)) as never;
  const soft = smoothstep(0.5, 0.0, uv().sub(0.5).length());
  const fade = smoothstep(0, 0.12, b!.add(drift).fract()).mul(smoothstep(1, 0.75, b!.add(drift).fract()));
  const blink = sin(time.mul(d!.mul(2).add(1)).add(a!.mul(60)))
    .mul(flicker)
    .add(flicker.oneMinus());
  material.colorNode = tint(look.color, look.power);
  material.opacityNode = soft.mul(soft).mul(fade).mul(blink);
  const motes = new InstancedMesh(new PlaneGeometry(1, 1), material as never, count);
  const still = new Matrix4();
  for (let index = 0; index < count; index++) motes.setMatrixAt(index, still);
  motes.frustumCulled = false;
  motes.renderOrder = 20;
  return motes;
}

const driftingNoise = (at: Node<"vec3">, octaves: number): Node<"float"> =>
  settledGraphics()?.profile.paintedNoise
    ? groundFractalNoise(at.xy.add(vec2(at.z, at.z.mul(0.7))), octaves)
    : mx_fractal_noise_float(at, octaves);

export function castShafts(
  shafts: readonly { from: Vector3; to: Vector3; wide: number }[],
  look: { color: string; power: number },
) {
  const group = new Group();
  for (const [index, { from, to, wide }] of shafts.entries()) {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      fog: false,
    });
    const across = smoothstep(0, 0.5, uv().x).mul(smoothstep(1, 0.5, uv().x));
    const along = smoothstep(0, 0.18, uv().y).mul(smoothstep(1, 0.55, uv().y).mul(0.8).add(0.2));
    const dust = driftingNoise(
      vec3(
        uv()
          .x.mul(3)
          .add(uniform(index * 3.7)),
        uv().y.mul(1.2).sub(time.mul(0.03)),
        time.mul(0.05),
      ),
      3,
    )
      .mul(0.5)
      .add(0.7);
    material.colorNode = tint(look.color, look.power);
    material.opacityNode = across.mul(across).mul(along).mul(dust);
    const along3 = to.clone().sub(from);
    const beam = new Mesh(new PlaneGeometry(wide, along3.length()), material);
    beam.position.copy(from).add(to).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), along3.normalize());
    beam.renderOrder = 18;
    group.add(beam);
  }
  return group;
}

export function rollMist(
  banks: readonly { at: Vector3; wide: number; tall: number }[],
  look: { color: string; power: number },
) {
  const group = new Group();
  for (const [index, { at, wide, tall }] of banks.entries()) {
    const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const place = uniform(index);
    const wisps = driftingNoise(
      vec3(uv().x.mul(3.2).add(place.mul(5.1)).add(time.mul(0.03)), uv().y.mul(1.8), time.mul(0.04).add(place)),
      4,
    )
      .mul(0.75)
      .add(0.5);
    const edge = smoothstep(0, 0.3, uv().x)
      .mul(smoothstep(1, 0.7, uv().x))
      .mul(smoothstep(0, 0.35, uv().y))
      .mul(smoothstep(1, 0.35, uv().y));
    material.colorNode = tint(look.color);
    material.opacityNode = edge.mul(wisps.clamp(0, 1)).mul(uniform(look.power));
    material.scaleNode = uniform(new Vector2(wide, tall)) as never;
    const bank = new Mesh(new PlaneGeometry(1, 1), material as never);
    bank.position.copy(at);
    bank.frustumCulled = false;
    bank.renderOrder = 10 + index;
    group.add(bank);
  }
  return group;
}

const OAK = new MeshStandardMaterial({ color: "#4a2f1c", roughness: 0.8 });
const BRASS = new MeshStandardMaterial({ color: "#e0a63c", roughness: 0.32, metalness: 0.85 });
const HEM = "#f0bd4e";

export async function raiseBanner(emblemUrl: string, cloth: string, size: number, light: Vector3) {
  const group = new Group();
  const map = await new TextureLoader().loadAsync(emblemUrl);
  map.colorSpace = SRGBColorSpace;
  const pole = new Mesh(new CylinderGeometry(0.035, 0.05, 3.1, 8), OAK);
  pole.position.y = 1.55;
  const bar = new Mesh(new CylinderGeometry(0.028, 0.028, 1.02, 8), OAK);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 2.82, 0.07);
  const knob = new Mesh(new SphereGeometry(0.085, 10, 8), BRASS);
  knob.position.y = 3.16;
  const ends = [-0.53, 0.53].map((x) => {
    const end = new Mesh(new SphereGeometry(0.05, 8, 6), BRASS);
    end.position.set(x, 2.82, 0.07);
    return end;
  });
  const geometry = new PlaneGeometry(0.88, 1.75, 10, 18);
  const spots = geometry.attributes.position!;
  for (let index = 0; index < spots.count; index++) {
    const share = (spots.getY(index) + 0.875) / 1.75;
    if (share < 0.2)
      spots.setY(
        index,
        spots.getY(index) +
          (1 - Math.abs(spots.getX(index)) / 0.44) * -0.3 * (1 - share / 0.2) +
          0.1 * (1 - share / 0.2),
      );
  }
  const material = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.85 });
  material.addEventListener("dispose", () => map.dispose());
  const down = uv().y.oneMinus();
  const wave = sin(uv().x.mul(5).add(down.mul(4)).sub(time.mul(2.2))).mul(down.mul(0.11));
  material.positionNode = positionLocal.add(vec3(0, 0, wave.add(down.mul(down).mul(0.12))));
  const crestAt = vec3(uv().x.sub(0.5).mul(1.14).add(0.5), uv().y.sub(0.56).mul(2.27).add(0.5), 0).xy;
  const crest = texture(map, crestAt);
  const inside = smoothstep(0, 0.01, crestAt.x)
    .mul(smoothstep(1, 0.99, crestAt.x))
    .mul(smoothstep(0, 0.01, crestAt.y))
    .mul(smoothstep(1, 0.99, crestAt.y));
  const trim = smoothstep(0.43, 0.445, uv().x.sub(0.5).abs())
    .add(smoothstep(0.955, 0.962, uv().y))
    .clamp(0, 1);
  const dyed = mix(tint(cloth), color(HEM), trim);
  const through = positionWorld.sub(cameraPosition).normalize().dot(uniform(light.clone())).max(0).pow(2);
  const folds = sin(uv().x.mul(14).add(down.mul(3)))
    .mul(0.07)
    .add(0.96);
  const marked = smoothstep(0.1, 0.22, crest.rgb.dot(vec3(0.3, 0.5, 0.2)));
  const painted = mix(dyed, crest.rgb.mul(1.25), crest.a.mul(inside).mul(marked)).mul(folds);
  material.colorNode = painted as never;
  material.emissiveNode = painted.mul(through.mul(0.9).add(0.12)) as never;
  const flag = new Mesh(geometry, material);
  flag.position.set(0, 1.94, 0.09);
  group.add(pole, bar, knob, flag, ...ends);
  group.traverse((part) => {
    if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
  });
  group.scale.setScalar(size);
  return group;
}

const seenWithin = (geometry: PlaneGeometry, reach: number): PlaneGeometry => {
  geometry.boundingSphere = new Sphere(new Vector3(), reach);
  return geometry;
};

export function lightFire(
  size: number,
  tone: { deep: string; bright: string } = { deep: "#ff5a14", bright: "#ffd27a" },
) {
  const group = new Group();
  const flames = new SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  });
  const lick = driftingNoise(vec3(uv().x.mul(3.4), uv().y.mul(2.2).sub(time.mul(1.9)), time.mul(0.6)), 3);
  const x = uv()
    .x.sub(0.5)
    .add(lick.mul(uv().y.mul(0.28)))
    .abs()
    .mul(2);
  const shape = smoothstep(uv().y.oneMinus().mul(0.78).add(0.04), uv().y.oneMinus().mul(0.2), x).mul(
    smoothstep(0, 0.1, uv().y),
  );
  const heat = shape.mul(uv().y.oneMinus().mul(1.2).add(lick.mul(0.5)).add(0.25)).clamp(0, 1);
  flames.colorNode = mix(tint(tone.deep, 2.2), tint(tone.bright, 4), heat);
  flames.opacityNode = heat.mul(shape);
  flames.scaleNode = uniform(new Vector2(size, size * 1.5)) as never;
  const fire = new Mesh(seenWithin(new PlaneGeometry(1, 1), size * 1.1), flames as never);
  fire.position.y = size * 0.62;
  const halo = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  const glow = smoothstep(0.5, 0, uv().sub(0.5).length());
  halo.colorNode = tint(tone.deep).mul(sin(time.mul(9)).mul(0.06).add(0.9));
  halo.opacityNode = glow.mul(glow).mul(glow).mul(0.5);
  halo.scaleNode = uniform(new Vector2(size * 7, size * 7)) as never;
  const aura = new Mesh(seenWithin(new PlaneGeometry(1, 1), size * 5), halo as never);
  aura.position.y = size * 0.6;
  for (const part of [fire, aura]) part.renderOrder = 16;
  group.add(fire, aura);
  return group;
}

export function layCobbles(
  spots: readonly (readonly [number, number, number])[],
  heightAt: (x: number, z: number) => number,
  tones: readonly string[],
) {
  const next = random(51);
  const stones = new InstancedMesh(
    new CylinderGeometry(0.46, 0.52, 0.05, 6, 1),
    new MeshStandardMaterial({ roughness: 0.8, flatShading: true }),
    spots.length,
  );
  const colours = tones.map((tone) => new Color(tone));
  spots.forEach(([x, z, size], spot) => {
    stones.setColorAt(spot, colours[Math.floor(next() * tones.length)]!);
    stones.setMatrixAt(
      spot,
      new Matrix4().compose(
        new Vector3(x, heightAt(x, z) + 0.012 + next() * 0.012, z),
        new Quaternion().setFromAxisAngle(
          new Vector3((next() - 0.5) * 0.08, 1, (next() - 0.5) * 0.08).normalize(),
          next() * Math.PI,
        ),
        new Vector3(size * (0.85 + next() * 0.3), 1, size * (0.85 + next() * 0.3)),
      ),
    );
  });
  stones.receiveShadow = true;
  stones.frustumCulled = false;
  return stones;
}

export function standBrazier(size: number) {
  const group = new Group();
  const iron = new MeshStandardMaterial({ color: "#3a3230", roughness: 0.5, metalness: 0.6, flatShading: true });
  const bowl = new Mesh(new CylinderGeometry(0.34, 0.2, 0.2, 10, 1), iron);
  bowl.position.y = 0.62;
  const rim = new Mesh(new CylinderGeometry(0.37, 0.37, 0.05, 10), BRASS);
  rim.position.y = 0.73;
  const coals = new Mesh(new CylinderGeometry(0.3, 0.3, 0.04, 10), new MeshBasicNodeMaterial({ color: "#ff7a1e" }));
  coals.position.y = 0.75;
  const legs = [0, 1, 2].map((leg) => {
    const post = new Mesh(new CylinderGeometry(0.03, 0.045, 0.66, 5), iron);
    const turn = (leg / 3) * Math.PI * 2;
    post.position.set(Math.cos(turn) * 0.2, 0.31, Math.sin(turn) * 0.2);
    post.rotation.set(Math.sin(turn) * 0.28, 0, -Math.cos(turn) * -0.28);
    return post;
  });
  const fire = lightFire(0.62);
  fire.position.y = 0.72;
  group.add(bowl, rim, coals, fire, ...legs);
  for (const part of [bowl, rim, ...legs]) part.castShadow = true;
  group.scale.setScalar(size);
  return group;
}
