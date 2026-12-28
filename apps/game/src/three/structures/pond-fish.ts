import type { CaughtFish } from "@bibliothecadao/eternum";
import { fishOfKind, type FishSpecies } from "@bibliothecadao/types";
import { ConeGeometry, CylinderGeometry, IcosahedronGeometry, OctahedronGeometry } from "three";
import { combineParts, piece, type KitPart } from "./realm-kit-primitives";

interface FishShape {
  back: string;
  flank: string;
  fin: string;
  depth: number;
  tail: number;
}

const shapes = {
  "silver-minnow": { back: "#86b8ce", flank: "#e9ffff", fin: "#bcdcdc", depth: 0.12, tail: 0.14 },
  "speckled-perch": { back: "#526932", flank: "#d8c758", fin: "#ec9146", depth: 0.23, tail: 0.2 },
  "red-carp": { back: "#c03822", flank: "#ff8d44", fin: "#ff502e", depth: 0.26, tail: 0.3 },
  "pond-loach": { back: "#64442d", flank: "#a49b4c", fin: "#786337", depth: 0.1, tail: 0.1 },
  "blue-trout": { back: "#2c5e93", flank: "#9cd9f1", fin: "#547fc6", depth: 0.16, tail: 0.2 },
  "sun-pike": { back: "#79772e", flank: "#ebc244", fin: "#d29a21", depth: 0.12, tail: 0.18 },
  "lantern-koi": { back: "#fff9df", flank: "#fffdf4", fin: "#ed7623", depth: 0.21, tail: 0.24 },
  "glass-eel": { back: "#45c6bc", flank: "#b6f5f2", fin: "#78e2dd", depth: 0.07, tail: 0.08 },
  "mist-sturgeon": { back: "#655685", flank: "#b39eca", fin: "#433965", depth: 0.14, tail: 0.22 },
  "crown-koi": { back: "#c32a37", flank: "#fff5d5", fin: "#ffbe36", depth: 0.24, tail: 0.28 },
  "moon-catfish": { back: "#2b2863", flank: "#8a9cd6", fin: "#5545a8", depth: 0.18, tail: 0.19 },
  "sunken-pearlback": { back: "#268d91", flank: "#fff2d6", fin: "#49cec0", depth: 0.27, tail: 0.24 },
} satisfies Record<FishSpecies, FishShape>;

export function fishScale(size: number) {
  return 0.8 + (0.4 * size) / 63;
}

export function fishGeometry(fish: CaughtFish) {
  const species = fishOfKind(fish.species).species;
  const { back, flank, fin, depth, tail } = shapes[species];
  const parts: KitPart[] = [];
  const gleam = fish.shimmer ? "#ffdf69" : flank;
  const body = new IcosahedronGeometry(1, 1);
  parts.push(piece(body.scale(0.42, depth, depth * 0.8), flank, 0.07));
  const fluke = new ConeGeometry(1, 0.28, 6, 1, true)
    .scale(1, 1, 0.24)
    .rotateZ(-Math.PI / 2)
    .scale(1, tail, tail);
  parts.push(piece(fluke, fish.shimmer ? gleam : fin, -0.41));
  function oval(x: number, y: number, z: number, length: number, height: number, width: number, color: string) {
    parts.push(piece(new IcosahedronGeometry(1, 1).scale(length, height, width), color, x, y, z));
  }
  oval(0.07, depth * 0.38, 0, 0.4, depth * 0.7, depth * 0.74, back);
  const crown = species === "crown-koi";
  const pike = species === "sun-pike";
  if (pike || species === "mist-sturgeon") oval(0.45, -0.015, 0, 0.16, 0.055, 0.055, flank);
  parts.push(
    piece(new ConeGeometry(1, crown ? 0.24 : 0.13, 5).scale(0.15, 1, 0.035).rotateZ(0.5), fin, pike ? -0.19 : 0, depth),
  );
  for (const side of [-1, 1]) {
    const z = side * depth;
    oval(0.31, depth * 0.18, z * 0.64, 0.045, 0.05, 0.03, "#161536");
    oval(0.326, depth * 0.26, z * 0.64 + side * 0.024, 0.015, 0.015, 0.01, "#ffffff");
    parts.push(
      piece(new IcosahedronGeometry().scale(0.13, 0.045, 0.07).rotateZ(0.55), fin, 0.04, -depth * 0.52, z * 0.65),
    );
    if (species === "speckled-perch" || species === "blue-trout" || species === "lantern-koi" || crown) {
      for (let i = -1; i <= 1; i++) {
        const bar = species === "speckled-perch";
        const spot = species === "blue-trout";
        oval(
          0.06 + i * 0.16,
          depth * 0.25,
          z * (i === 0 ? 0.76 : 0.69),
          bar || spot ? 0.03 : 0.08,
          bar ? depth * 0.72 : spot ? 0.03 : 0.09,
          0.02,
          spot || bar ? back : crown ? "#c32a37" : fin,
        );
      }
    }
    if (species === "moon-catfish" || species === "pond-loach") {
      const length = species === "moon-catfish" ? 0.35 : 0.14;
      const whisker = new CylinderGeometry(0.004, 0.015, length, 5);
      whisker.rotateX(side * 1.95);
      parts.push(piece(whisker, gleam, 0.42, -0.07, side * (length * 0.46 + 0.03)));
    }
  }
  if (species === "mist-sturgeon" || species === "sunken-pearlback" || fish.shimmer) {
    for (let i = -2; i <= 2; i++)
      parts.push(piece(new OctahedronGeometry(0.05), gleam, 0.05 + i * 0.105, depth * (1.08 - 0.045 * i * i)));
  }
  return combineParts(parts);
}
