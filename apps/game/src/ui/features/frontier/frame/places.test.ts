import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, beforeAll, expect, it } from "vitest";

import { layerMark } from "../hud/map-layers";
import { placeSwitch, type PlaceSwitchView, tabBar } from "./places";

const switcher: PlaceSwitchView = {
  realm: { icon: "wonder-havoc-realm-0", current: false, open: () => undefined },
  layer: { icon: layerMark(0), label: words.world, current: true, open: false, single: true, press: () => undefined },
};
const PHONE = { width: 390, upright: true };

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

it.each([
  [
    "a computer's switch",
    hudLook("frontier", false),
    (look: ReturnType<typeof hudLook>) => placeSwitch(look, switcher, true),
  ],
  [
    "a phone's bar",
    hudLook("frontier", true),
    (look: ReturnType<typeof hudLook>) => tabBar(look, { places: [], switcher }, PHONE),
  ],
])("names the realm's own mark on the Realm button of %s", (_, look, build) => {
  const drawn = drawPart(look, build(look));
  clear = drawn.clear;
  const realm = drawn.surface.querySelector(`button[aria-label="${words.realm}"]`);
  expect(realm?.getAttribute("data-realm-mark")).toBe(switcher.realm.icon);
});

it.each([360, 390, 768])("fills a %i wide phone's bar with tabs of one width, from rim to rim", (width) => {
  const look = hudLook("frontier", true);
  const drawn = drawPart(look, tabBar(look, { places: [], switcher }, { width, upright: true }));
  clear = drawn.clear;
  const widths = [...drawn.surface.querySelectorAll("button")].map((tab) => parseFloat(tab.style.width));
  const half = (width - look.frame.card * 2) / 2;
  expect(widths).toEqual([half, half]);
});
