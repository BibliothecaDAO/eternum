import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { APP_LOOK } from "@/three/ui/ui-look";
import type { UiBox, UiNode } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { type GalleryStand, galleryScreen } from "./gallery";

let view: UiView;
let surface: HTMLElement;

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
});

afterEach(() => {
  view.dispose();
  surface.remove();
});

const hold: GalleryStand["hold"] = (_, first) => [first, () => {}];

it.each([
  { name: "app on a phone", look: APP_LOOK, phone: true },
  { name: "app on a computer", look: APP_LOOK, phone: false },
  { name: "match on a phone", look: hudLook("frontier", true), phone: true },
  { name: "match on a computer", look: hudLook("frontier", false), phone: false },
])("shows every part of the kit: $name", ({ look, phone }) => {
  const { viewStyle, outlined, ...parts } = kitOf(look);
  view = new UiView(surface, viewStyle);
  const stand = {
    kit: { viewStyle, outlined, ...parts },
    look,
    phone,
    hold,
    iconUrl: "/icon.webp",
    pictureUrl: "/art.webp",
  };
  view.show(() => galleryScreen(stand, { width: phone ? 390 : 1280, height: 800 }));
  const shown = [...surface.querySelectorAll<HTMLElement>("[data-part]")].map(({ dataset }) => dataset.part);
  expect(shown.toSorted()).toEqual(Object.keys(parts).toSorted());
});

/** Pairs the check reads as one because their sample is a bare box or a bare line of text, each with what sets it apart. */
const NOT_DOUBLES = {
  "shade is rule": "A shade darkens the scene behind words; a rule is a line between them",
  "bigTitle is read": "A big title sizes itself to its place and is traced over the scene",
  "plate is chip": "A plate frames any body its caller gives; a chip is one figure or word",
};

const shapeOf = (node: UiNode | false | null | undefined): string => {
  if (!node) return "";
  if (!("children" in node)) return node.kind;
  const { tag, attributes } = node.element ?? {};
  const inside = node.children.map(shapeOf).filter(Boolean);
  return `${node.kind}<${tag ?? ""} ${attributes?.role ?? ""}>(${[...new Set(inside)].join(" ")})`;
};

it("has no element that is another one in other sizes, colours or gaps", () => {
  const stand = { kit: kitOf(APP_LOOK), look: APP_LOOK, phone: false, hold, iconUrl: "/i.webp", pictureUrl: "/p.webp" };
  const sections = galleryScreen(stand, { width: 1280, height: 800 }).children as readonly UiBox[];
  const drawn = sections.map(({ element, children }) => ({
    name: element!.label!,
    shapes: new Set((children.at(-1) as UiBox).children.map(shapeOf)),
  }));
  const doubles = drawn.flatMap(({ name, shapes }) =>
    drawn
      .filter((other) => other.name !== name && [...shapes].every((shape) => other.shapes.has(shape)))
      .map((other) => `${name} is ${other.name}`),
  );
  expect(doubles).toEqual(Object.keys(NOT_DOUBLES));
});
