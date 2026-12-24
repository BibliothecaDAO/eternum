import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { NOTHING_DRAWN } from "@/testing/nothing-drawn";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { type BuildScreen, buildScreen, type BuildTile } from "./build-screen";

const PHONE = { width: 360, height: 300 };
const look = hudLook("frontier", true);

const tileOf = (index: number): BuildTile => ({
  key: `tile-${index}`,
  group: "economy",
  opensAt: index,
  icon: "wheat",
  name: `Mill ${index}`,
  does: [`gives ${index}`],
  adds: `adds ${index}`,
  standing: { kind: "price", prices: [] },
});
const TILES = Array.from({ length: 8 }, (_, index) => tileOf(index));

beforeAll(giveTestPageAnInterfaceSurface);

let view: UiView | undefined;
afterEach(() => view?.dispose());

const choose = (chosen: string | undefined) => {
  const screen: BuildScreen = {
    tiles: TILES,
    chosen,
    bane: null,
    refusal: undefined,
    sending: false,
    onChoose: () => {},
    onBuild: () => {},
    onClose: () => {},
  };
  view!.show(() => buildScreen(screen, { look, ...PHONE }));
  view!.advance(10);
};

const heightsOf = (said: string): number[] => {
  const heights: number[] = [];
  const line = (_x: number, y: number, words: string) => void (words.toLowerCase() === said && heights.push(y));
  view!.draw({ ...NOTHING_DRAWN, line });
  return heights.toSorted((one, other) => one - other);
};

it("brings the building picked into sight on a phone, over the foot that names it, wherever the list stood", async () => {
  const surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, kitOf(look).viewStyle);
  const expectInSight = (index: number) => {
    const [title] = heightsOf(words.build.toLowerCase());
    const [card] = heightsOf(`adds ${index}`);
    expect(card).toBeGreaterThan(title);
    expect(card).toBeLessThan(heightsOf(`mill ${index}`).at(-1)!);
  };
  choose("tile-0");
  await vi.waitFor(() => expectInSight(0));
  choose("tile-7");
  expectInSight(7);
  choose("tile-0");
  expectInSight(0);
  surface.remove();
});
