import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorldFx, type IconFxSpec } from "./world-fx";

function textureOf(image?: object): THREE.Texture {
  const texture = new THREE.Texture();
  if (image) texture.image = image;
  return texture;
}

function iconSpec(overrides: Partial<IconFxSpec> = {}): IconFxSpec {
  return {
    animate: (fx) => {
      fx.setOpacity(1);
      return true;
    },
    size: 1.25,
    texture: textureOf(),
    type: "resource",
    x: 4,
    y: 5,
    z: 6,
    ...overrides,
  };
}

function onlyMesh(scene: THREE.Scene): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  return scene.getObjectsByProperty("type", "Mesh")[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
}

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

describe("an icon effect's flat mesh", () => {
  it.each([
    ["its image's width and height", { height: 64, width: 128 }],
    ["an off-page image's natural size", { height: 0, naturalHeight: 64, naturalWidth: 128, width: 0 }],
  ])("keeps the picture's proportions from %s", (_name, image) => {
    const scene = new THREE.Scene();
    new WorldFx(scene).spawnIconFx(iconSpec({ texture: textureOf(image) }));

    expect(onlyMesh(scene).scale.x).toBeCloseTo(2.5);
    expect(onlyMesh(scene).scale.y).toBeCloseTo(1.25);
  });

  it("takes the size its animation sets", () => {
    const scene = new THREE.Scene();
    const worldFx = new WorldFx(scene);
    worldFx.spawnIconFx(
      iconSpec({
        animate: (fx) => {
          fx.setScale(2.5, 1.25, 1);
          return true;
        },
      }),
    );

    worldFx.update(0.016);

    expect(onlyMesh(scene).scale.toArray()).toEqual([2.5, 1.25, 1]);
  });

  it("draws after the world and is never hidden by the ground", () => {
    const scene = new THREE.Scene();
    new WorldFx(scene).spawnIconFx(iconSpec());

    expect(onlyMesh(scene).material.depthTest).toBe(false);
    expect(onlyMesh(scene).renderOrder).toBe(10_000);
  });

  it("fades out and leaves the scene once ended", async () => {
    const scene = new THREE.Scene();
    const worldFx = new WorldFx(scene);
    const handle = worldFx.spawnIconFx(iconSpec());
    expect(scene.children[0].children).toHaveLength(1);

    handle.end();
    worldFx.update(1);
    await handle.promise;

    expect(scene.children[0].children).toHaveLength(0);
  });
});

describe("an effect's promise", () => {
  it("settles when the effect is disposed", async () => {
    const scene = new THREE.Scene();
    const handle = new WorldFx(scene).spawnIconFx(iconSpec());

    handle.dispose();

    await expect(handle.promise).resolves.toBeUndefined();
    expect(scene.children[0].children).toHaveLength(0);
  });

  it("settles for every effect when they are all destroyed", async () => {
    const scene = new THREE.Scene();
    const worldFx = new WorldFx(scene);
    const icon = worldFx.spawnIconFx(iconSpec());
    const text = worldFx.spawnTextFx({ color: "#fff", text: "queued", x: 0, y: 0, z: 0 });

    worldFx.destroy();

    await expect(Promise.all([icon.promise, text.promise])).resolves.toEqual([undefined, undefined]);
    expect(scene.children).toHaveLength(0);
  });
});
