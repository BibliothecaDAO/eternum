import { compactIconUrl, iconUrl } from "@/ui/design-system/icon-meaning";
import { MemoryRouter } from "react-router-dom";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { pageLeft } from "@/testing/stood-at";
import { picturesOf } from "@/testing/game-interface";
import { languages } from "@bibliothecadao/types";
import { chooseLanguage } from "@/language";
import { NOTHING_DRAWN } from "@/testing/nothing-drawn";
import { nonEmpty } from "@/testing/non-empty";
import { DESKTOP_RAIL, PENNANT } from "@/three/game-ui/frame-places";
import { cutOf, drawPicture } from "@/three/ui/ui-pen";
import { UiView } from "@/three/ui/ui-view";
import { courtArt, kitOf } from "@/three/ui/ui-kit";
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
  const plate = build(look);
  const mark = compactIconUrl("realm");
  expect(mark).toMatch(/^data:image\/svg\+xml,/);
  expect(picturesOf(plate)).toContain(mark);
  const drawn = drawPart(look, plate);
  clear = drawn.clear;
  const realm = drawn.surface.querySelector(`button[aria-label="${words.realm}"]`);
  expect(realm?.getAttribute("data-realm-mark")).toBe(switcher.realm.icon);
});

it("locks Realm while there is no realm to open", () => {
  const look = hudLook("frontier", false);
  const plate = placePlate(look, { ...switcher, realm: { ...switcher.realm, open: undefined } });
  const drawn = drawPart(look, plate);
  clear = drawn.clear;
  expect(drawn.surface.querySelector<HTMLButtonElement>("[data-realm-mark]")?.disabled).toBe(true);
  expect(picturesOf(plate)).toContain(iconUrl("lock"));
  expect(picturesOf(placePlate(look, switcher))).not.toContain(iconUrl("lock"));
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

it("shows the same shortcuts in Menu and the pennants", () => {
  const desktop = navigation(true, vi.fn());
  const phone = navigation(false, vi.fn());
  const pictures = picturesOf(placeDoors(hudLook("frontier", false), desktop.places, 600));
  const rail = pictures.filter((url) => url !== courtArt.tool(PENNANT.width, false));
  expect(pictures.length - rail.length).toBe(4);
  const menu = picturesOf(phone.menu(hudLook("frontier", true), 374, 700));
  expect(rail).toHaveLength(desktop.places.length);
  expect(rail.length).toBeGreaterThan(0);
  expect(new Set(rail).size).toBe(rail.length);
  expect(menu.filter((picture) => rail.includes(picture))).toEqual(rail);
});

const paintedPennants = (view: UiView) => {
  const painted: string[] = [];
  view.draw({
    ...NOTHING_DRAWN,
    image: (_x, y, node, clip) => {
      if (node.height !== PENNANT.height) return;
      painted.push(
        node.url === courtArt.tool(node.width, true)
          ? "active"
          : node.url === courtArt.tool(node.width, false)
            ? "rest"
            : "unknown",
      );
      expect(y + node.height).toBeLessThanOrEqual(clip.bottom);
      const svg = new DOMParser().parseFromString(
        decodeURIComponent(node.url.split(",")[1]!),
        "image/svg+xml",
      ).documentElement;
      const picture = {
        naturalWidth: Number(svg.getAttribute("width")),
        naturalHeight: Number(svg.getAttribute("height")),
      };
      const drawImage = vi.fn();
      drawPicture({ drawImage } as unknown as CanvasRenderingContext2D, picture as HTMLImageElement, cutOf(node, 1));
      expect(drawImage).toHaveBeenCalledWith(picture, 0, 0, node.width, node.height);
    },
  });
  return painted;
};

const checkPennants = (width: number) => {
  const look = hudLook("frontier", false, 12);
  const places = placesFor(true, vi.fn());
  const surface = document.createElement("div");
  Object.defineProperty(surface, "clientWidth", { value: width });
  const view = new UiView(surface, kitOf(look).viewStyle);
  try {
    for (const target of nonEmpty(places)) {
      for (const selected of [false, true]) {
        const tools = places.map((place) => ({ ...place, current: selected && place === target }));
        view.show((available) => placeDoors(look, tools, available));
        expect([...surface.querySelectorAll("[data-cut-words]")].map((node) => node.textContent)).toEqual([]);
        const button = surface.querySelector<HTMLElement>(`[data-place-key="${target.key}"]`)!;
        button.dispatchEvent(
          Object.assign(new MouseEvent("pointermove", { bubbles: true }), { pointerId: 1, pointerType: "mouse" }),
        );
        expect(paintedPennants(view)).toEqual(tools.map((place) => (place.current ? "active" : "rest")));
      }
    }
  } finally {
    view.dispose();
  }
};

it.each(languages)("keeps every hovered and selected pennant whole in %s", async (language) => {
  await chooseLanguage(language);
  try {
    checkPennants(820);
    checkPennants(1280 - 2 * DESKTOP_RAIL.edge);
    checkPennants(1280);
    checkPennants(1440);
  } finally {
    await chooseLanguage("en");
  }
});

it.each(DEEP_LAYER_TIERS)("shows the gold depth mark in the switch for layer %i", (depth) => {
  const layer = { ...switcher.layer, icon: layerMark(depth), label: layerWord(depth) };
  const places = { ...switcher, layer };
  const phone = footBar(hudLook("frontier", true), { places: [], switcher: places }, { width: 390, upright: true });
  const desktop = placePlate(hudLook("frontier", false), places);
  const mark = iconUrl(layer.icon);
  expect(picturesOf(phone)).toContain(mark);
  expect(picturesOf(desktop)).toContain(mark);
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

it("keeps all computer shortcuts in two pairs around Day", () => {
  const look = hudLook("frontier", false);
  const pressed: (string | null)[] = [];
  const doors = placeDoors(
    look,
    placesFor(true, (key) => pressed.push(key)),
    600,
  );
  expect(sizeWithin(doors, 600)).toEqual({ width: 526, height: 150 });
  expect(sizeWithin(placePlate(look, switcher), 220)).toEqual({ width: 200, height: 64 });
  const drawn = drawPart(look, doors);
  clear = drawn.clear;
  const buttons = [...drawn.surface.querySelectorAll("button")];
  buttons.forEach((button) => button.click());
  expect(pressed).toEqual(["research", "season", "shop", "settings"]);
  expect(drawn.surface.querySelector("[data-place-key=feed]")).toBeNull();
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
  ["season", "a computer's doors", (look: HudLook, places: PlaceView[]) => placeDoors(look, places, 600)],
])("shows the playtest that %s is lit in %s", (lit, _, build) => {
  const look = hudLook("frontier", lit === "chat");
  const places = placesFor(lit === "season", () => undefined).map((place) => ({
    ...place,
    current: place.key === lit,
  }));
  const drawn = drawPart(look, build(look, places));
  clear = drawn.clear;
  const read = [...drawn.surface.querySelectorAll(LIT_BUTTONS)].map((button) => button.getAttribute("data-place-key"));
  expect(read.filter((key) => key !== null)).toEqual([lit]);
});

it("keeps the visible pennants next to Day and speaks each name once", () => {
  const look = hudLook("frontier", false);
  const places = placesFor(true, vi.fn());
  const positions = (shown: PlaceView[]) => {
    const drawn = drawPart(look, placeDoors(look, shown, 600));
    try {
      const buttons = [...drawn.surface.querySelectorAll<HTMLElement>("[data-place-key]")];
      expect(buttons.map((button) => [button.ariaLabel, button.textContent])).toEqual(
        shown.map(({ spoken, label }) => [spoken, label]),
      );
      return Object.fromEntries(buttons.map((button) => [button.dataset.placeKey, pageLeft(button)]));
    } finally {
      drawn.clear();
    }
  };
  const full = positions(places);
  const early = places.filter((place) => place.key !== "research");
  expect(positions(early)).toEqual({ season: full.season, shop: full.shop, settings: full.settings });
  expect(positions(early.filter((place) => place.key !== "shop"))).toEqual({
    season: full.season,
    settings: full.shop,
  });
});
