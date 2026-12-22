import { type Object3D, Scene } from "three";
import type { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { beforeEach, expect, it, vi } from "vitest";
import { WorldFx } from "./world-fx";

const spec = { color: "#fff", text: "-120", x: 4, y: 5, z: 6 };

const only = (scene: Scene): Object3D => scene.children[0].children[0];

const opacityOf = (effect: Object3D) => (effect.children[0] as CSS2DObject).element.style.opacity;

beforeEach(() => {
  class MockElement {}
  const ownerDocument = { defaultView: { Element: MockElement, HTMLElement: MockElement } };
  vi.stubGlobal("document", {
    createElement: vi.fn(() =>
      Object.assign(new MockElement(), {
        appendChild: vi.fn(),
        className: "",
        nodeType: 1,
        ownerDocument,
        parentNode: null,
        remove: vi.fn(),
        setAttribute: vi.fn(),
        style: {},
        textContent: "",
      }),
    ),
  });
});

it("floats a word up and aside, fades it out, then takes it off the scene and settles", async () => {
  const scene = new Scene();
  const worldFx = new WorldFx(scene);
  const ended = worldFx.spawnTextFx(spec);
  const effect = only(scene);
  expect(worldFx.hasActiveEffects()).toBe(true);

  worldFx.update(0.75);
  expect(effect.position.toArray()).toEqual([4.6, 6, 6]);
  expect(opacityOf(effect)).toBe("1");

  worldFx.update(1);
  expect(effect.position.x).toBeCloseTo(5.35);
  expect(effect.position.y).toBe(7.25);
  expect(opacityOf(effect)).toBe("0.5");

  worldFx.update(0.25);
  await ended;
  expect(scene.children[0].children).toHaveLength(0);
  expect(worldFx.hasActiveEffects()).toBe(false);
});

it("settles every effect still shown when it is destroyed, and leaves the scene", async () => {
  const scene = new Scene();
  const worldFx = new WorldFx(scene);
  const shown = [worldFx.spawnTextFx(spec), worldFx.spawnTextFx(spec)];

  worldFx.destroy();

  await expect(Promise.all(shown)).resolves.toEqual([undefined, undefined]);
  expect(scene.children).toHaveLength(0);
});
