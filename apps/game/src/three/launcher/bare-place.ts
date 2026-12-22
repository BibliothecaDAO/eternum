import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
} from "three";

import type { Pose } from "./camera-walk";
import type { Place, PlaceBuilding, PlaceFiles } from "./place";

interface BareLand {
  sky: number;
  ground: number;
  blocks: readonly { at: [x: number, z: number]; size: [x: number, y: number, z: number]; lift?: number }[];
  rest: Pose;
  from: Pose;
  to: Pose;
}

const STONE = 0xb7a78a;

export const barePlace = (land: BareLand): PlaceFiles => ({
  load: async () => {},
  build: (building) => buildBareLand(land, building),
});

async function buildBareLand(land: BareLand, { compile, breathe }: PlaceBuilding): Promise<Place> {
  const scene = new Scene();
  scene.background = new Color(land.sky);
  scene.fog = new Fog(land.sky, 30, 110);
  const sun = new DirectionalLight(0xffe2b0, 3);
  sun.position.set(12, 20, 8);
  const ground = new Mesh(new PlaneGeometry(300, 300), new MeshStandardMaterial({ color: land.ground }));
  ground.rotation.x = -Math.PI / 2;
  const stone = new MeshStandardMaterial({ color: STONE });
  scene.add(sun, new AmbientLight(0xbfd0ff, 1), ground);
  await breathe();
  for (const { at, size, lift = 0 } of land.blocks) {
    const block = new Mesh(new BoxGeometry(...size), stone);
    block.position.set(at[0], lift + size[1] / 2, at[1]);
    scene.add(block);
    await breathe();
  }
  await compile(scene, scene);
  return {
    scene,
    stand: () => land.rest,
    arriveFrom: () => ({ pose: land.from, seconds: 1.6 }),
    leaveTo: () => ({ pose: land.to, seconds: 1 }),
    advance: () => {},
    dispose: () => {
      scene.traverse((part) => {
        if (part instanceof Mesh) part.geometry.dispose();
      });
      ground.material.dispose();
      stone.dispose();
      sun.dispose();
    },
  };
}
