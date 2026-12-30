import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { counterBox } from "@/launcher/shop/pay-seat";
import { setCameraToPose } from "./camera-pose";
import { HOME_ISLES, spotOf } from "./home-isles";
import type { PlaceScreen } from "./place";
import { beforeTheStall } from "./shop";

const stallOnScreen = (isles: keyof typeof HOME_ISLES, screen: PlaceScreen) => {
  const shop = spotOf(HOME_ISLES[isles].shop);
  const camera = new PerspectiveCamera(24, screen.width / screen.height);
  setCameraToPose(camera, beforeTheStall(shop, screen));
  camera.updateMatrixWorld();
  const { x, y } = new Vector3(shop[0], 1, shop[1]).project(camera);
  return { left: ((1 + x) * screen.width) / 2, top: ((1 - y) * screen.height) / 2 };
};

it.each([
  { width: 820, height: 1100, phone: true },
  { width: 1100, height: 820, phone: false },
])("keeps the stall in the same clear spot after turning the tablet to $width × $height", (screen) => {
  const cold = stallOnScreen(screen.phone ? "phone" : "desktop", screen);
  const turned = stallOnScreen(screen.phone ? "desktop" : "phone", screen);
  expect(turned.left).toBeCloseTo(cold.left);
  expect(turned.top).toBeCloseTo(cold.top);
  const counter = counterBox(screen);
  expect(turned.left).toBeGreaterThan(0);
  expect(turned.left).toBeLessThan(screen.phone ? screen.width : counter.left);
  expect(turned.top).toBeGreaterThan(0);
  expect(turned.top).toBeLessThan(screen.phone ? counter.top : screen.height);
});
