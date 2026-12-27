import { existsSync } from "node:fs";
import { join } from "node:path";

import { gloryTierName, gloryTiers } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { STOCK_FACE } from "@/three/constants/kit-pictures";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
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

it("tells every rank apart by its ring", () => {
  const rings = RANKS.map((rank) => picturesOf(portrait(FACE, false, 34, { rank }))[1]!.url);
  expect(new Set(rings).size).toBe(RANKS.length);
});

it("frames an unranked player in a cut tile", () => {
  const face = portrait(FACE, false, 34, { rank: "none" });
  expect(face.children).toMatchObject([
    { paint: { rendered: { tile: { face: "well" } } } },
    { children: [{ url: FACE, cut: 4 }] },
  ]);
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
