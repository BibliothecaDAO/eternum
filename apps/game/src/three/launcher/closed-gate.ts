import { ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShapeGeometry } from "three";
import { uniform } from "three/tsl";

import type { GameModeName } from "@bibliothecadao/types";

import { type Fog, raiseFog } from "./gate-fog";
import { fogPooledTo } from "./fog-shapes";
import { GAME_MARKS } from "./game-marks/drawn-marks";
import { facetedGeometry } from "./game-marks/faceted-piece";
import { markMetal } from "./game-marks/mark-metal";
import { hexagonRing, hexagonShape } from "./hexagon";

const POOL_BOX = { wide: 2.6, tall: 2.6 } as const;
const POOLS = [
  { level: 0.15, near: 0.1 },
  { level: -0.6, near: 0.95 },
] as const;
const OPENS_IN_SECONDS = 1.6;
const ASLEEP = 0.5;

interface GameGate {
  group: Group;
  open(isOpen: boolean): void;
  advance(seconds: number): void;
}

const raiseFrame = (reach: number): Mesh[] => {
  const dark = new Mesh(
    new ShapeGeometry(hexagonShape(reach * 1.09)),
    new MeshBasicMaterial({ color: "#1a0f36", fog: false }),
  );
  dark.position.z = -0.06;
  const ring = new Mesh(
    new ExtrudeGeometry(hexagonRing(reach * 1.1, reach * 0.94), {
      depth: 0.3,
      bevelSize: 0.06,
      bevelThickness: 0.06,
      bevelSegments: 1,
    }),
    new MeshStandardMaterial({ color: "#3a3066", emissive: "#120c26", roughness: 1, metalness: 0, flatShading: true }),
  );
  ring.position.z = 0.5;
  return [dark, ring];
};

export const closedGateMaker = (reach: number) => {
  const frame = raiseFrame(reach);
  const poolsAt = POOLS.map(({ level, near }) => ({ shape: fogPooledTo(POOL_BOX, level), near }));
  return (game: GameModeName, markSize: number): GameGate => {
    const group = new Group();
    const asleep = uniform(ASLEEP);
    const mark = new Mesh(facetedGeometry(GAME_MARKS[game].pieces), markMetal(asleep).material);
    mark.scale.setScalar(markSize);
    mark.position.set(0, markSize * 0.05, 0.2);
    const pools = poolsAt.map(({ shape, near }): Fog => {
      const fog = raiseFog(shape, { ...POOL_BOX, scale: 0.85, glow: 0.7, dim: 1.5 });
      fog.mesh.position.z = near;
      fog.mesh.scale.setScalar(reach);
      return fog;
    });
    group.add(...frame.map((part) => part.clone()), mark, ...pools.map(({ mesh }) => mesh));
    let [isWantedOpen, opened] = [false, 0];
    return {
      group,
      open: (isOpen) => void (isWantedOpen = isOpen),
      advance(seconds) {
        const step = seconds / OPENS_IN_SECONDS;
        opened = Math.min(1, Math.max(0, opened + (isWantedOpen ? step : -step)));
        asleep.value = ASLEEP * (1 - opened);
        for (const { mesh, returned } of pools) {
          returned.value = 1 - opened;
          mesh.visible = opened < 1;
        }
      },
    };
  };
};
