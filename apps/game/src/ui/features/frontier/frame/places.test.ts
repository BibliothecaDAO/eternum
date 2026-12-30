import { MemoryRouter } from "react-router-dom";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { picturesOf } from "@/testing/game-interface";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { sizeWithin } from "@/three/ui/ui-layout";
import { InGame } from "@/testing/in-game";
import { installLabGame } from "@/testing/frontier/fixture-game";
import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { LIT_BUTTONS } from "../../../../../scripts/client-playtest/browser-session.mjs";
import { DEEP_LAYER_TIERS, layerMark, layerWord } from "../hud/map-layers";
import { footBar, placeDoors, placePlate, type PlaceSwitchView } from "./places";
import { usePlaceViews, type PlaceView } from "./use-place-views";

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

const navigation = (desktop: boolean, openSurface: (key: string | null) => void) => {
  let views!: ReturnType<typeof usePlaceViews>;
  const Read = () => {
    views = usePlaceViews({
      desktop,
      openSurface,
      surface: null,
      researchReady: false,
      shop: true,
      achievements: true,
      feedUnread: 12,
      chatUnread: 3,
      newSteps: 0,
      remind: false,
    });
    return null;
  };
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      {},
      createElement(InGame, { store: installLabGame("frontier", false), children: createElement(Read) }),
    ),
  );
  return views;
};

const placesFor = (desktop: boolean, openSurface: (key: string | null) => void) =>
  navigation(desktop, openSurface).places;

it("shows the same shortcuts in Menu and the desktop rail", () => {
  const desktop = navigation(true, vi.fn());
  const phone = navigation(false, vi.fn());
  const rail = picturesOf(placeDoors(hudLook("frontier", false), desktop.places, 600));
  const menu = picturesOf(phone.menu(hudLook("frontier", true), 374, 700));
  expect(rail).toHaveLength(desktop.places.length);
  expect(rail.length).toBeGreaterThan(0);
  expect(new Set(rail).size).toBe(rail.length);
  expect(menu.filter((picture) => rail.includes(picture))).toEqual(rail);
});

it.each(DEEP_LAYER_TIERS)("shows the dock's depth mark in the switch for layer %i", (depth) => {
  const layer = { ...switcher.layer, icon: layerMark(depth), label: layerWord(depth) };
  const places = { ...switcher, layer };
  const phone = footBar(hudLook("frontier", true), { places: [], switcher: places }, { width: 390, upright: true });
  const desktop = placePlate(hudLook("frontier", false), places);
  expect(picturesOf(phone)).toContain(iconUrl(layer.icon));
  expect(picturesOf(desktop)).toContain(iconUrl(layer.icon));
});

it.each([360, 390, 430])("opens Realm, Surface, Chat and Menu in order across %i px", (width) => {
  const look = hudLook("frontier", true);
  const pressed: (string | null)[] = [];
  const open = (key: string | null) => pressed.push(key);
  const places = placesFor(false, open);
  const controls = {
    realm: { ...switcher.realm, open: () => open("realm") },
    layer: { ...switcher.layer, label: layerWord(0), single: false, press: () => open("layer") },
  };
  const bar = footBar(look, { places, switcher: controls }, { width, upright: true });
  const drawn = drawPart(look, bar);
  clear = drawn.clear;
  expect(sizeWithin(bar, width)).toEqual({ width, height: 64 });
  expect(drawn.surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  const buttons = [...drawn.surface.querySelectorAll("button")];
  buttons.forEach((button) => button.click());
  expect(pressed).toEqual(["realm", "layer", "chat", "menu"]);
  expect(drawn.surface.querySelector("[data-place-pill]")?.getAttribute("aria-expanded")).toBe("false");
  expect(drawn.surface.querySelector(`[aria-label="${words.unreadChatMessages(3)}"]`)?.textContent).toBe("3");
});

it("keeps all computer shortcuts in one column with their own actions and counts", () => {
  const look = hudLook("frontier", false);
  const pressed: (string | null)[] = [];
  const doors = placeDoors(
    look,
    placesFor(true, (key) => pressed.push(key)),
    600,
  );
  expect(sizeWithin(doors, 340)).toEqual({ width: 190, height: 352 });
  expect(sizeWithin(placePlate(look, switcher), 220)).toEqual({ width: 200, height: 64 });
  const drawn = drawPart(look, doors);
  clear = drawn.clear;
  const buttons = [...drawn.surface.querySelectorAll("button")];
  buttons.filter((button) => button.dataset.placeKey !== "leave").forEach((button) => button.click());
  expect(pressed).toEqual(["research", "season", "feed", "achievements", "shop", "settings"]);
  expect(drawn.surface.querySelector(`[role="img"][aria-label="${words.unreadFeedEvents(12)}"]`)?.textContent).toBe(
    "12",
  );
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
    "chat",
    "a phone's bar",
    (look: HudLook, places: PlaceView[]) => footBar(look, { places, switcher }, { width: 390, upright: true }),
  ],
  ["feed", "a computer's doors", (look: HudLook, places: PlaceView[]) => placeDoors(look, places, 600)],
])("shows the playtest that %s is lit in %s", (lit, _, build) => {
  const look = hudLook("frontier", lit === "chat");
  const places = placesFor(lit === "feed", () => undefined).map((place) => ({ ...place, current: place.key === lit }));
  const drawn = drawPart(look, build(look, places));
  clear = drawn.clear;
  const read = [...drawn.surface.querySelectorAll(LIT_BUTTONS)].map((button) => button.getAttribute("data-place-key"));
  expect(read.filter((key) => key !== null)).toEqual([lit]);
});
