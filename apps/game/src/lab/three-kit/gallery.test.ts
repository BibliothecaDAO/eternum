import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { APP_LOOK } from "@/three/ui/ui-look";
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
  const { viewStyle, ...parts } = kitOf(look);
  view = new UiView(surface, viewStyle);
  const stand = { kit: { viewStyle, ...parts }, look, phone, hold, iconUrl: "/icon.webp", pictureUrl: "/art.webp" };
  view.show(() => galleryScreen(stand, { width: phone ? 390 : 1280, height: 800 }));
  const shown = [...surface.querySelectorAll<HTMLElement>("[data-part]")].map(({ dataset }) => dataset.part);
  expect(shown.toSorted()).toEqual(Object.keys(parts).toSorted());
});
