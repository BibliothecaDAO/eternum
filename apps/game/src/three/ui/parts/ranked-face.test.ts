import { existsSync } from "node:fs";
import { join } from "node:path";

import { gloryTierName, gloryTiers } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { rankRing, STOCK_FACE } from "@/three/constants/kit-pictures";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { appViewStyle } from "../ui-kit";
import { APP_LOOK, APP_LOOKS } from "../ui-look";
import { column, type UiBox, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import { portraitOf } from "./portrait";

const RANKS = gloryTiers.map(({ id }) => id);
const FACE = "/knight.webp";
const portrait = portraitOf(APP_LOOK);
let view: UiView;
let surface: HTMLElement;

const show = (node: UiNode) => view.show(() => column([node], { align: "start" }));
const picturesOf = ({ children }: UiBox) =>
  children.flatMap((node) => (node && node.kind === "image" ? [{ url: node.url }] : []));

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, appViewStyle());
});
afterEach(() => {
  view.dispose();
  surface.remove();
});

it.each(RANKS.flatMap((rank) => [34, 62].map((size) => ({ rank, size }))))(
  "lays a ring that is drawn over the face: $rank at $size",
  ({ rank, size }) => {
    const [face, ring] = picturesOf(portrait(FACE, false, size, { rank }));
    expect(face?.url).toBe(FACE);
    expect(existsSync(join(process.cwd(), "public", ring!.url))).toBe(true);
  },
);

it("gives each rank a ring of its own, and a small face a cut of its own", () => {
  const rings = RANKS.flatMap((rank) =>
    [34, 62].map((size) => picturesOf(portrait(FACE, false, size, { rank }))[1]!.url),
  );
  expect(new Set(rings).size).toBe(RANKS.length * 2);
});

it("frames a player without a rank in the kit's tile in the launcher, and in a plain ring in a match", () => {
  const unranked = (look: typeof APP_LOOK) => picturesOf(portraitOf(look)(FACE, false, 34, { rank: "none" }));
  expect(unranked(APP_LOOK).map(({ url }) => url)).not.toContain(rankRing("none", "small"));
  expect(unranked(APP_LOOKS.match).map(({ url }) => url)).toEqual([FACE, rankRing("none", "small")]);
});

it("shows the game's own face where the player's is not known, never an empty ring", () => {
  const [face] = picturesOf(portrait(null, false, 34, { rank: "gold" }));
  expect(face!.url).toBe(STOCK_FACE);
});

it("speaks the rank, and a plain ring says nothing", () => {
  show(portrait(FACE, false, 34, { rank: "gold" }));
  expect(surface.querySelector("[aria-label]")?.getAttribute("aria-label")).toBe(gloryTierName("gold"));
  show(portrait(FACE, false, 34, { rank: "none" }));
  expect(surface.querySelector("[aria-label]")).toBeNull();
});

it("is the button of the player it shows", () => {
  const act = vi.fn();
  show(portrait(FACE, false, 34, { rank: "silver", label: "Aldric", press: act }));
  const button = surface.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe(`Aldric, ${gloryTierName("silver")}`);
  button.click();
  expect(act).toHaveBeenCalledOnce();
});
