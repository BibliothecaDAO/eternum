import { PointLight, Scene } from "three";
import { expect, it } from "vitest";

import { BACKEND_LOOKS } from "./backend-looks";
import { settleGraphics } from "./render-profile";
import type { RendererActiveMode } from "./renderer-backend";
import { sceneLightOf } from "./scene-light";

const startOn = (backend: RendererActiveMode) =>
  settleGraphics({ look: BACKEND_LOOKS[backend], compilesShadersSynchronously: false, isPhone: false });
const lightsIn = (scene: Scene) => scene.children.filter((child) => child instanceof PointLight);

it("gives a WebGPU scene one light, whoever asks and however often", () => {
  startOn("webgpu");
  const scene = new Scene();
  const light = sceneLightOf(scene);
  expect(sceneLightOf(scene)).toBe(light);
  expect(lightsIn(scene)).toEqual([light!.light]);
  expect(sceneLightOf(new Scene())).not.toBe(light);
});

it("gives a WebGL2 scene no light", () => {
  startOn("webgl2-fallback");
  const scene = new Scene();
  expect(sceneLightOf(scene)).toBeNull();
  expect(lightsIn(scene)).toEqual([]);
});

it("keeps the light with the first who claims it until they let it go, dark in between", () => {
  startOn("webgpu");
  const light = sceneLightOf(new Scene())!;
  const [first, second] = [{}, {}];
  expect(light.claim(first)).toBe(true);
  light.light.intensity = 5;
  expect(light.claim(second)).toBe(false);
  light.release(second);
  expect(light.light.intensity).toBe(5);
  light.release(first);
  expect(light.light.intensity).toBe(0);
  expect(light.claim(second)).toBe(true);
});
