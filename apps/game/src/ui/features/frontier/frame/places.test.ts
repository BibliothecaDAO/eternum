import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { LIT_BUTTONS } from "../../../../../scripts/client-playtest/browser-session.mjs";
import { layerMark } from "../hud/map-layers";
import { footBar, placeDoors, placePlate, type PlaceSwitchView, type PlaceView } from "./places";

const switcher: PlaceSwitchView = {
  realm: { icon: "wonder-havoc-realm-0", current: false, open: () => undefined },
  layer: { icon: layerMark(0), label: words.world, current: true, open: false, single: true, press: () => undefined },
};

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

it.each([
  ["a computer's plate", hudLook("frontier", false), (look: ReturnType<typeof hudLook>) => placePlate(look, switcher)],
  [
    "a phone's bar",
    hudLook("frontier", true),
    (look: ReturnType<typeof hudLook>) => footBar(look, { places: [], switcher }, { width: 390, upright: true }),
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
  [360, ["menu", "chat"]],
  [360, ["armies", "menu", "chat"]],
  [430, ["armies", "menu", "chat"]],
])("fills a phone's %i px with its places in one row, each word whole: %s", (width, keys) => {
  const look = hudLook("frontier", true);
  const bar = footBar(look, { places: placesNamed(keys), switcher }, { width, upright: true });
  const drawn = drawPart(look, bar);
  clear = drawn.clear;
  expect(Math.round(bar.width!)).toBe(width);
  expect(drawn.surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  const names = [...drawn.surface.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"));
  expect(names.slice(2)).toEqual(keys);
});

it("draws a computer's places in one bar, each pressed by its own door, a count over the door it belongs to", () => {
  const look = hudLook("frontier", false);
  const pressed: string[] = [];
  const doors = placesNamed(["research", "season", "shop", "menu"]).map((place) => ({
    ...place,
    press: () => pressed.push(place.key),
    count: place.key === "menu" ? { value: "12", label: "news" } : undefined,
  }));
  const drawn = drawPart(look, placeDoors(look, doors));
  clear = drawn.clear;
  const buttons = [...drawn.surface.querySelectorAll("button")];
  buttons.forEach((button) => button.click());
  expect(pressed).toEqual(["research", "season", "shop", "menu"]);
  expect(drawn.surface.querySelector('[role="img"][aria-label="news"]')!.textContent).toBe("12");
});

it("lights the place a computer's player is in, and opens the other", () => {
  const look = hudLook("frontier", false);
  const open = vi.fn();
  const drawn = drawPart(look, placePlate(look, { ...switcher, realm: { ...switcher.realm, open } }));
  clear = drawn.clear;
  const [realm, layer] = [words.realm, `${words.mapView}, ${words.world}`].map(
    (name) => drawn.surface.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!,
  );
  expect([realm, layer].map((button) => button!.getAttribute("aria-current"))).toEqual([null, "page"]);
  realm!.click();
  expect(open).toHaveBeenCalledOnce();
});

it.each([
  [
    "season",
    "a phone's bar",
    (look: HudLook, places: PlaceView[]) => footBar(look, { places, switcher }, { width: 390, upright: true }),
  ],
  ["menu", "a computer's doors", placeDoors],
])("shows the playtest that %s is lit in %s", (lit, _, build) => {
  const look = hudLook("frontier", false);
  const places = placesNamed(["menu", "season"]).map((place) => ({ ...place, current: place.key === lit }));
  const drawn = drawPart(look, build(look, places));
  clear = drawn.clear;
  const read = [...drawn.surface.querySelectorAll(LIT_BUTTONS)].map((button) => button.getAttribute("data-place-key"));
  expect(read.filter((key) => key !== null)).toEqual([lit]);
});
