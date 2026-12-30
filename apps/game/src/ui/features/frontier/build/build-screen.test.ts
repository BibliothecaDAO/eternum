import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { NOTHING_DRAWN } from "@/testing/nothing-drawn";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { words } from "@/ui/design-system/kit/words";
import { formatCharge } from "@bibliothecadao/types";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { type BuildScreen, buildScreen, type BuildTile } from "./build-screen";

const look = hudLook("frontier", true);

const tileOf = (index: number, group: BuildTile["group"] = "economy"): BuildTile => ({
  key: `tile-${index}`,
  group,
  opensAt: index,
  icon: "wheat",
  name: `Mill ${index}`,
  does: [`gives ${index}`],
  adds: `adds ${index}`,
  standing: { kind: "price", prices: [] },
});
const TILES = [...Array.from({ length: 8 }, (_, index) => tileOf(index)), tileOf(8, "army")];

beforeAll(giveTestPageAnInterfaceSurface);

let view: UiView | undefined;
afterEach(() => view?.dispose());

const choose = (chosen: string, height: number, placing: Partial<BuildScreen> = {}) => {
  const screen: BuildScreen = {
    tiles: TILES,
    chosen,
    bane: null,
    refusal: undefined,
    sending: false,
    onChoose: () => {},
    onBuild: () => {},
    onClose: () => {},
    ...placing,
  };
  const page = { width: 360, height };
  view!.show(() => column([buildScreen(screen, { look, ...page })], page));
  view!.advance(10);
};

const heightsOf = (said: string): number[] => {
  const heights: number[] = [];
  const line = (_x: number, y: number, words: string) => void (words.toLowerCase() === said && heights.push(y));
  view!.draw({ ...NOTHING_DRAWN, line });
  return heights.toSorted((one, other) => one - other);
};

const open = (): (() => void) => {
  const surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, kitOf(look).viewStyle);
  return () => surface.remove();
};

it("wraps both charges inside a narrow phone building card", async () => {
  const close = open();
  const store = tileOf(9, "places");
  store.standing = {
    kind: "price",
    prices: [
      { of: "wheat", amount: 6000, short: false },
      { of: "wood", amount: 1500, short: false },
    ],
  };
  choose("tile-0", 640, { tiles: [...TILES, store] });
  await vi.waitFor(() => {
    const first = heightsOf(formatCharge(6000));
    const second = heightsOf(formatCharge(1500));
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(second[0]).toBeGreaterThan(first[0]!);
  });
  close();
});

it("brings the building picked into sight on a phone, between its heading and its gain, wherever the list stood", async () => {
  const close = open();
  const expectInSight = (index: number) => {
    const [title] = heightsOf(`mill ${index}`);
    const [card] = heightsOf(`adds ${index}`);
    expect(card).toBeGreaterThan(title);
    expect(card).toBeLessThan(heightsOf(`gives ${index}`)[0]!);
    expect(document.querySelector("h2")?.textContent).toBe(TILES[index]!.name);
    expect(document.querySelector("[data-build-chosen]")?.textContent).not.toContain(TILES[index]!.name);
  };
  choose("tile-0", 460, { plots: { used: 4, total: 9 } });
  await vi.waitFor(() => expectInSight(0));
  expect(heightsOf(words.plotsUsed(4, 9))).toHaveLength(1);
  const family = () => heightsOf(words.buildGroups.economy.toLowerCase());
  const top = family();
  expect(top).toHaveLength(1);
  choose("tile-7", 460);
  expectInSight(7);
  expect(family()).toEqual(top);
  choose("tile-0", 460);
  expectInSight(0);
  close();
});

it("keeps the list still between two buildings side by side on a page too short for a whole card", async () => {
  const close = open();
  choose("tile-8", 290);
  await vi.waitFor(() => expect(heightsOf("adds 0")).toHaveLength(1));
  const stood = heightsOf("adds 0");
  choose("tile-0", 290);
  expect(heightsOf("adds 0")).toEqual(stood);
  choose("tile-8", 290);
  expect(heightsOf("adds 0")).toEqual(stood);
  close();
});

it("folds to the picked building alone while it is placed on a phone, and one press brings the list back", () => {
  const close = open();
  const onUnfold = vi.fn();
  choose("tile-0", 700, { folded: true, onUnfold, onTurn: () => {} });
  const button = (name: string) =>
    [...document.querySelectorAll("button")].find(({ textContent }) => textContent === name);
  expect(document.querySelectorAll("[data-build-card]")).toHaveLength(0);
  expect(button(words.build)).toBeDefined();
  expect(document.querySelector("[data-build-chosen]")?.textContent).toContain(words.buildingPanel.cost + words.free);
  expect(button(words.turn)).toBeDefined();
  button(words.places.allBuildings)!.click();
  expect(onUnfold).toHaveBeenCalledOnce();
  close();
});

it("keeps the only offered plot in view without a button back to the same choice", () => {
  const close = open();
  const tile = tileOf(1);
  const onBuild = vi.fn();
  choose(tile.key, 320, { tiles: [tile], folded: true, onUnfold: vi.fn(), onBuild });
  const sheet = document.querySelector("[data-build-placing]")!;
  expect(sheet.querySelector("h2")?.textContent).toBe(tile.name);
  const controls = [...sheet.querySelectorAll("button")].filter((button) => button.textContent);
  expect(controls.map((button) => button.textContent)).toEqual([words.build]);
  controls[0]!.click();
  expect(onBuild).toHaveBeenCalledOnce();
  close();
});
