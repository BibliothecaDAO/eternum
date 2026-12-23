import { Scene } from "three";
import { expect, it } from "vitest";

import { ISLAND_POSES } from "./island-ports";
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

it("keeps an island's sign on its island where the page is drawn clear of a notch", async () => {
  const place = await withSigns(landFor("phone")).build({
    screen: () => ({ ...DESKTOP, phone: true }),
  } as PlaceBuilding);
  const [x, y] = place.signAt("frontier", { width: 390, height: 844, phone: true });
  const clear = { width: 390, height: 844 - 47 - 34, phone: true, headInset: 47, footInset: 34 };
  expect(place.signAt("frontier", clear)).toEqual([x, y - 47]);
});
