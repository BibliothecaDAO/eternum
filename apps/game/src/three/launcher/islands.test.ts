import { PerspectiveCamera, Scene, Vector3 } from "three";
import { expect, it } from "vitest";

import { setCameraToPose } from "./camera-walk";
import { ISLAND_PORTS, ISLAND_POSES } from "./island-ports";
import { withSigns } from "./islands";
import type { PlaceBuilding, PlaceFiles } from "./place";

const DESKTOP = { width: 1440, height: 900, phone: false };

const landFor = (size: "phone" | "desktop"): PlaceFiles => ({
  load: async () => {},
  build: async () => ({
    scene: new Scene(),
    stand: () => ISLAND_POSES[size],
    advance: () => {},
    dispose: () => {},
  }),
});

const drawnIslandAt = (size: "phone" | "desktop", { width, height }: typeof DESKTOP) => {
  const { at, size: reach } = ISLAND_PORTS[size].frontier;
  const camera = new PerspectiveCamera(ISLAND_POSES[size].fov, width / height, 0.1, 500);
  setCameraToPose(camera, ISLAND_POSES[size]);
  camera.updateMatrixWorld();
  const { x, y } = new Vector3(at[0], 0, at[1] + reach + 0.5).project(camera);
  return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
};

it.each(["phone", "desktop"] as const)(
  "keeps a sign on its island when the %s land's window is resized",
  async (size) => {
    const built = { ...DESKTOP, phone: size === "phone" };
    const place = await withSigns(landFor(size)).build({ screen: () => built } as PlaceBuilding);
    const resized = { ...DESKTOP, phone: size !== "phone" };
    const [x, y] = place.signAt("frontier", resized);
    const island = drawnIslandAt(size, resized);
    expect(x).toBeCloseTo(island.x, 3);
    expect(y).toBeCloseTo(Math.min(island.y, DESKTOP.height - 130), 3);
  },
);
