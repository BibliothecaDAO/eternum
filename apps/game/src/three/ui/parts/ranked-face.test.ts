import { existsSync } from "node:fs";
import { join } from "node:path";

import { gloryTierName, gloryTiers } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it } from "vitest";

import { STOCK_FACE } from "@/three/constants/kit-pictures";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { VIEW_STYLE } from "../ui-kit";
import { column, type UiBox, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import { rankedFace } from "./ranked-face";

const RANKS = ["none", ...gloryTiers.map(({ id }) => id)] as const;
const FACE = "/knight.webp";
const ranked = (rank: (typeof RANKS)[number], size = 34, face: string | null = FACE) =>
  rankedFace(face, size, { rank, room: size, bladesLift: 0 });
let view: UiView;
let surface: HTMLElement;

const show = (node: UiNode) => view.show(() => column([node], { align: "start" }));
const picturesOf = ({ children }: UiBox) =>
  children.flatMap((node) => (node && node.kind === "image" ? [{ url: node.url }] : []));

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
});
afterEach(() => {
  view.dispose();
  surface.remove();
});

it.each(RANKS.flatMap((rank) => [34, 62].map((size) => ({ rank, size }))))(
  "lays a ring that is drawn over the face: $rank at $size",
  ({ rank, size }) => {
    const [face, ring] = picturesOf(ranked(rank, size));
    expect(face?.url).toBe(FACE);
    expect(existsSync(join(process.cwd(), "public", ring!.url))).toBe(true);
  },
);

it("gives each rank a ring of its own, and a small face a cut of its own", () => {
  const rings = RANKS.flatMap((rank) => [34, 62].map((size) => picturesOf(ranked(rank, size))[1]!.url));
  expect(new Set(rings).size).toBe(RANKS.length * 2);
});

it("shows the game's own face where the player's is not known, never an empty ring", () => {
  const [face] = picturesOf(ranked("gold", 34, null));
  expect(face!.url).toBe(STOCK_FACE);
});

it("speaks the rank, and a plain ring says nothing", () => {
  show(ranked("gold"));
  expect(surface.querySelector("[aria-label]")?.getAttribute("aria-label")).toBe(gloryTierName("gold"));
  show(ranked("none"));
  expect(surface.querySelector("[aria-label]")).toBeNull();
});
