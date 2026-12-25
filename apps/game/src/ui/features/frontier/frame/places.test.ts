import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, beforeAll, expect, it } from "vitest";

import { LIT_BUTTONS } from "../../../../../scripts/client-playtest/browser-session.mjs";
import { layerMark } from "../hud/map-layers";
import { footBar, type PlaceSwitchView, placeButtons, type PlaceView } from "./places";

const switcher: PlaceSwitchView = {
  realm: { icon: "wonder-havoc-realm-0", current: false, open: () => undefined },
  layer: { icon: layerMark(0), label: words.world, current: true, open: false, single: true, press: () => undefined },
};

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

it.each([
  [
    "a computer's foot",
    hudLook("frontier", false),
    (look: ReturnType<typeof hudLook>) => footBar(look, { places: [], switcher }, 1440),
  ],
  [
    "a phone's bar",
    hudLook("frontier", true),
    (look: ReturnType<typeof hudLook>) => footBar(look, { places: [], switcher }, 390),
  ],
])("names the realm's own mark on the Realm button of %s", (_, look, build) => {
  const drawn = drawPart(look, build(look));
  clear = drawn.clear;
  const realm = drawn.surface.querySelector(`button[aria-label="${words.realm}"]`);
  expect(realm?.getAttribute("data-realm-mark")).toBe(switcher.realm.icon);
});

const placesNamed = (keys: readonly string[]): PlaceView[] =>
  keys.map((key) => ({ key, label: key, spoken: key, icon: "crown", current: false, press: () => undefined }));

it.each([
  [360, ["season", "chat"]],
  [360, ["research", "season", "chat"]],
  [430, ["research", "season", "chat"]],
])("fills a phone's %i px with its places in one row, each word whole: %s", (width, keys) => {
  const look = hudLook("frontier", true);
  const bar = footBar(look, { places: placesNamed(keys), switcher }, width);
  const drawn = drawPart(look, bar);
  clear = drawn.clear;
  expect(Math.round(bar.width!)).toBe(width);
  expect(drawn.surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  const names = [...drawn.surface.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"));
  expect(names.slice(2)).toEqual(keys);
});

it("stands a computer's places on both sides of its armies, and leaves the rare ones to the top", () => {
  const look = hudLook("frontier", false);
  const armies = () => column([], { width: 200, height: 80, element: { tag: "section", label: words.armies } });
  const all = placesNamed(["research", "feed", "season", "achievements", "shop", "chat", "settings"]);
  const namesIn = (box: ReturnType<typeof footBar>) => {
    clear?.();
    const drawn = drawPart(look, box);
    clear = drawn.clear;
    return [...drawn.surface.querySelectorAll("button, section")].map((part) => part.getAttribute("aria-label"));
  };
  const foot = namesIn(footBar(look, { places: all, switcher, armies }, 1440));
  expect(foot.slice(2)).toEqual(["research", words.armies, "season", "shop", "chat"]);
  expect(namesIn(placeButtons(look, all))).toEqual(["feed", "achievements", "settings"]);
});

it.each([
  ["season", "a computer's foot", (look: HudLook, places: PlaceView[]) => footBar(look, { places, switcher }, 1440)],
  ["feed", "the row above", placeButtons],
])("shows the playtest that %s is lit in %s", (lit, _, build) => {
  const look = hudLook("frontier", false);
  const places = placesNamed(["feed", "season"]).map((place) => ({ ...place, current: place.key === lit }));
  const drawn = drawPart(look, build(look, places));
  clear = drawn.clear;
  const read = [...drawn.surface.querySelectorAll(LIT_BUTTONS)].map((button) => button.getAttribute("data-place-key"));
  expect(read.filter((key) => key !== null)).toEqual([lit]);
});
