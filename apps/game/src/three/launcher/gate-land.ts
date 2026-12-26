import { TroopType } from "@bibliothecadao/types";
import { Group, Mesh, type Object3D, PlaneGeometry, Vector3 } from "three";
import { abs, color, mix, mx_fractal_noise_float, smoothstep, time, uv, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { finishedMesh } from "@/three/structures/procgen-finish";
import { createProcgenMasonryMaterial } from "@/three/structures/procgen-masonry-material";
import { combineParts, cutStoneBlock, piece } from "@/three/structures/realm-kit-primitives";
import { SIDE_HEX } from "@/tokens";

import { castShafts, floatMotes, layCobbles, rollMist, standBrazier } from "./dressing";
import { castGlow } from "./glow";
import { GATE_SPIRE, type Spot } from "./grounds";
import type { LandSet, Stage } from "./land-set";

const { Knight, Archer, Paladin } = TroopType;
const SIDES = [-1, 1] as const;
const WAY = { near: 16, far: -3.6, half: 1.5 };

const standPosts = (heightAt: (x: number, z: number) => number) =>
  SIDES.flatMap((side) =>
    Array.from({ length: 11 }, (_, index) => {
      const z = WAY.far + 0.6 + index * 1.8;
      const x = side * (WAY.half + 0.28 + Math.sin(index * 5.3 + side) * 0.06);
      const broken = Math.sin(index * 3.7 + side * 2) * 0.16;
      const y = heightAt(x, z);
      return [
        piece(cutStoneBlock(0.42, 0.75 + broken, 0.42), "#8f8a94", x, y + 0.3, z, side * 0.06),
        piece(cutStoneBlock(0.54, 0.14, 0.54), "#aca5ae", x, y + 0.74 + broken / 2, z, side * 0.06),
        ...(index % 4 === 1 ? [] : [piece(cutStoneBlock(0.24, 0.3, 1.35), "#7c7784", x, y + 0.18, z + 0.9)]),
      ];
    }).flat(),
  );

const tearBreach = () => {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const at = uv().sub(0.5).mul(2);
  const ragged = mx_fractal_noise_float(vec3(at.x.mul(1.2), at.y.mul(2.1).sub(time.mul(0.35)), time.mul(0.15)), 4).mul(
    0.3,
  );
  const width = smoothstep(1, 0.1, abs(at.y.add(0.1))).mul(0.42);
  const from = abs(at.x.add(ragged.mul(0.6))).sub(width);
  const heart = smoothstep(0.02, -0.22, from);
  const edge = smoothstep(0.09, 0, abs(from));
  const flow = mx_fractal_noise_float(vec3(at.x.mul(3), at.y.mul(1.6).sub(time.mul(0.8)), time.mul(0.2)), 4)
    .mul(0.5)
    .add(0.6);
  material.colorNode = mix(color("#7a35ea").mul(1.2), color("#fbeaff").mul(1.5), heart.mul(flow).clamp(0, 1)).add(
    color("#c78bff").mul(edge.mul(1.6)),
  );
  material.opacityNode = smoothstep(0.16, 0, from).mul(smoothstep(1, 0.8, abs(at.y)));
  const breach = new Mesh(new PlaneGeometry(3.9, 3.8), material);
  breach.renderOrder = 9;
  return breach;
};

const MIST_PARTS = { after: 0.2, over: 2, by: 3, from: -3.6 };
const coverMist = (side: number) => {
  const cover = new Group();
  cover.add(
    rollMist(
      [
        { at: new Vector3(side * 5.4, 1.1, -2.4), wide: 8, tall: 3.4 },
        { at: new Vector3(side * 4.4, 0.7, -1), wide: 6.4, tall: 2.2 },
        { at: new Vector3(side * 6, 2.6, -4.4), wide: 9, tall: 5 },
      ],
      { color: "#7a56c4", power: 0.6 },
    ),
  );
  return cover;
};
const partMist = (covers: readonly Object3D[], add: Stage["add"], each: Stage["each"]) => {
  let seconds = 0;
  covers.forEach((cover) => add(cover));
  each((delta) => {
    seconds += delta;
    const share = Math.min(1, Math.max(0, (seconds - MIST_PARTS.after) / MIST_PARTS.over));
    covers.forEach((cover, index) => cover.position.setX(SIDES[index]! * (share * MIST_PARTS.by + MIST_PARTS.from)));
  });
};

const guard = (id: number, category: TroopType, nudge: Spot) => ({
  id,
  category,
  nudge,
  hex: [0, 0] as const,
  yaw: Math.PI,
  color: SIDE_HEX.own,
});

export const gateLand: LandSet = {
  ground: "gate",
  mood: "rift",
  heart: [0, 0],
  pieces: [],
  troops: [guard(1, Knight, [0.05, 1.5]), guard(2, Archer, [-0.8, 2.4]), guard(3, Paladin, [0.85, 2.3])],
  towers: [],
  spires: [{ hex: [0, 0], nudge: GATE_SPIRE, layer: "veil", scale: 2.7 }],
  light: { at: [0, 2.6, -2.6], tint: "#a86bff", power: 34, reach: 14 },
  async dress({ add, each, heightAt, breathe }) {
    add(finishedMesh(combineParts(standPosts(heightAt)), createProcgenMasonryMaterial(), "Causeway stone"));
    await breathe();
    const stones: [number, number, number][] = [];
    for (let row = 0; row < 104; row++)
      for (let col = -8; col <= 8; col++) {
        const x = (col + (row % 2) / 2) * 0.22;
        const z = WAY.far + row * 0.19;
        if (Math.abs(x) + Math.sin(x * 23 + z * 17) * 0.12 < WAY.half) stones.push([x, z, 0.21]);
      }
    add(layCobbles(stones, heightAt, ["#a39a94", "#8d8583", "#b5aca2", "#7b7478"]));
    await breathe();
    for (const z of [-2, 2, 6])
      for (const side of SIDES) {
        const at = side * (WAY.half + 0.2);
        const brazier = standBrazier(0.72);
        brazier.position.set(at, heightAt(at, z) + 0.1, z);
        add(brazier);
      }
    for (const side of SIDES) {
      const fire = castGlow("#ff8f3d", 2.6, 0.5);
      fire.position.set(side * 1.3, heightAt(side * 1.3, 4) + 0.12, 4);
      add(fire);
    }
    const breach = tearBreach();
    breach.position.set(0, heightAt(0, -3.3) + 1.5, -3.3);
    add(breach);
    partMist(
      SIDES.map((side) => coverMist(side)),
      add,
      each,
    );
    add(
      castShafts(
        [-2.4, -1, 0.4, 1.8].map((x, index) => ({
          from: new Vector3(x * 0.3, 3.6 - (index % 2), -4),
          to: new Vector3(x * 1.5, 0, 2.6 + (index % 2) * 1.4),
          wide: 1.5,
        })),
        { color: "#b98aff", power: 0.45 },
      ),
    );
    add(
      floatMotes(new Vector3(0, 0.2, -1), new Vector3(11, 8, 10), 240, {
        color: "#d4b0ff",
        power: 4,
        size: 0.07,
        rise: 0.09,
        flicker: 0.5,
      }),
    );
    add(
      rollMist(
        [-64, -32, 0, 32, 64].flatMap((x, index) => [
          { at: new Vector3(x, 0.4, -62 - (index % 2) * 4), wide: 72, tall: 15 },
          { at: new Vector3(x * 0.8 + 8, 1.6, -33 - (index % 2) * 2), wide: 52, tall: 10 },
          { at: new Vector3(x * 0.8 - 8, 0.3, -27 - (index % 2) * 2), wide: 46, tall: 5 },
        ]),
        { color: "#b57cb4", power: 0.95 },
      ),
    );
    add(
      rollMist(
        [
          { at: new Vector3(-9, 0.6, -12), wide: 20, tall: 4 },
          { at: new Vector3(9, 0.6, -13), wide: 20, tall: 4.4 },
          { at: new Vector3(0, 0.6, -15), wide: 26, tall: 5 },
        ],
        { color: "#b48ad6", power: 0.5 },
      ),
    );
  },
};
