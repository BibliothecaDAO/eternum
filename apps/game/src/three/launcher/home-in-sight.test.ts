import { Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { homeScreen } from "@/launcher/home/home-screen";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { WAYS } from "@/testing/place-ways";
import { areApart, stoodAt } from "@/testing/stood-at";
import { appViewStyle } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
import { words } from "@/ui/design-system/kit/words";
import { TERRAIN_GROUND_HEIGHT } from "@/three/terrain/terrain-surface";
import { setCameraToPose } from "./camera-pose";
import { islandsFor } from "./grounds";
import { type HomeIsles, homeStand, RACE_ISLES } from "./home-isles";
import { standThings } from "./things";

it.each(
  [
    [844, 390],
    [667, 375],
    [568, 320],
    [320, 568],
  ].flatMap(([width, height]) => [true, false].map((locked) => ({ width, height, locked }))),
)("keeps Home targets clear at $width × $height with locked doors $locked", ({ width, height, locked }) => {
  const screen = { width, height, phone: true };
  giveTestPageAnInterfaceSurface();
  const surface = document.createElement("div");
  Object.assign(surface.style, { width: width + "px", height: height + "px" });
  const view = new UiView(surface, appViewStyle());
  const islands = islandsFor("home-phone")!;
  const names = Object.keys(islands.isles) as (keyof HomeIsles)[];
  const objects = new Map(names.map((name) => [name, [new Group()]] as const));
  const things = standThings(new Scene(), objects, vi.fn(), islands);
  const pose = homeStand("phone")(screen);
  view.show(() =>
    homeScreen(
      {
        ...WAYS,
        player: locked ? null : WAYS.player,
        signIn: locked ? vi.fn() : null,
        news: null,
        invite: null,
        failure: null,
        purse: null,
        isLinkUnknown: false,
        play: { word: words.app.play, note: null, press: vi.fn() },
      },
      screen,
      (name) => things.signAt(name, pose, screen),
    ),
  );

  const signs = [...surface.querySelectorAll<HTMLElement>("[data-island]")];
  expect(signs.map((sign) => sign.dataset.island)).toEqual(["spire", "season", "castle", "shop"]);
  expect(surface.querySelectorAll("[data-island]:disabled")).toHaveLength(locked ? 4 : 0);
  const foot = stoodAt(surface.querySelector<HTMLElement>('[role="navigation"]')!);
  if (width > height) {
    const camera = new PerspectiveCamera(pose.fov, width / height);
    setCameraToPose(camera, pose);
    camera.updateMatrixWorld();
    const groundRow = (x: number, z: number) =>
      ((1 - new Vector3(x, TERRAIN_GROUND_HEIGHT, z).project(camera).y) * height) / 2;
    const [shop, street, radius] = islands.isles.shop;
    expect(groundRow(shop + radius, street)).toBeLessThan(foot.top);
    const [race, far, shore, length] = RACE_ISLES.phone;
    expect(groundRow(race - length - shore, far)).toBeGreaterThan(height);
  }
  const boxes = signs.map(stoodAt);
  for (const box of nonEmpty(boxes)) {
    expect(box.foot - box.top).toBeCloseTo(44);
    expect(box.foot).toBeLessThanOrEqual(foot.top);
    expect(nonEmpty(boxes).filter((other) => !areApart(box, other))).toEqual([box]);
  }
  view.dispose();
  things.dispose();
});
