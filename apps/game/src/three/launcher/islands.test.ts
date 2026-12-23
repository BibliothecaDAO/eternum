import { PerspectiveCamera, Scene, Vector3 } from "three";
import { expect, it } from "vitest";

import { setCameraToPose } from "./camera-pose";
import { ISLAND_PORTS, ISLAND_POSES } from "./island-ports";
import { withSigns } from "./islands";
import type { PlaceBuilding, PlaceFiles } from "./place";

const DESKTOP = { width: 1440, height: 900, phone: false };

const landFor = (size: "phone" | "desktop"): PlaceFiles => ({
  load: async () => {},
  forget: () => {},
  build: async () => ({
    scene: new Scene(),
    stand: () => ISLAND_POSES[size],
    advance: () => {},
    shown: () => {},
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

it("keeps an island's sign on its island where the page is drawn clear of a notch", async () => {
  const place = await withSigns(landFor("phone")).build({
    screen: () => ({ ...DESKTOP, phone: true }),
  } as PlaceBuilding);
  const [x, y] = place.signAt("frontier", { width: 390, height: 844, phone: true });
  const clear = { width: 390, height: 844 - 47 - 34, phone: true, headInset: 47, footInset: 34 };
  expect(place.signAt("frontier", clear)).toEqual([x, y - 47]);
});
