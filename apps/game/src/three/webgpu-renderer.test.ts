import {
  BoxGeometry,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGPUCoordinateSystem,
} from "three";
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, PhongLightingModel } from "three/webgpu";
import { uniform } from "three/tsl";
import { afterEach, expect, it, vi } from "vitest";

import { BACKEND_LOOKS } from "./backend-looks";
import { settleGraphics } from "./render-profile";
import { compileWebGLShaders } from "./test-utils/compile-webgl-shader";
import { WebGPURenderer } from "./webgpu-renderer";

const rendererWithCountedShaders = () => {
  const written: string[] = [];
  const kept = new Map<unknown, object>();
  const canvas = Object.assign(new EventTarget(), { style: {}, width: 1, height: 1 }) as unknown as HTMLCanvasElement;
  const answers: Record<PropertyKey, unknown> = {
    isWebGPUBackend: true,
    coordinateSystem: WebGPUCoordinateSystem,
    parameters: {},
    get: (owner: unknown) => {
      if (!kept.has(owner)) kept.set(owner, {});
      return kept.get(owner);
    },
    getBufferAttribute: (attribute: unknown) => attribute,
    getDomElement: () => canvas,
    getRenderCacheKey: () => "",
    createNodeBuilder: ({ name }: Mesh) => {
      written.push(name);
      return {
        context: {},
        build: () => undefined,
        vertexShader: "",
        fragmentShader: "",
        computeShader: null,
        getAttributesArray: () => [],
        getBindings: () => [],
        updateNodes: [],
        updateBeforeNodes: [],
        updateAfterNodes: [],
        observer: { needsRefresh: () => false },
        transforms: [],
      };
    },
  };
  const backend = new Proxy(answers, { get: (known, asked) => (asked in known ? known[asked] : () => undefined) });
  const renderer = Object.assign(new WebGPURenderer({ canvas }), { backend });
  return { renderer, written };
};

afterEach(() => vi.unstubAllGlobals());

it("draws a mesh prepared after its scene's light was added with the shader that preparation wrote", async () => {
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  const { renderer, written } = rendererWithCountedShaders();
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  camera.position.z = 5;
  const [beforeLight, afterLight] = ["before the light", "after the light"].map((name) =>
    Object.assign(new Mesh(new BoxGeometry(), new MeshStandardMaterial()), { name }),
  );
  await renderer.compileAsync(beforeLight!, camera, scene);
  scene.add(new DirectionalLight());
  await renderer.compileAsync(afterLight!, camera, scene);
  scene.add(afterLight!);
  renderer.render(scene, camera);
  expect(written.filter((name) => name === "after the light")).toHaveLength(1);
});

it("lights every surface but water without a shine at Low, and with one at the other qualities", () => {
  const computer = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: false };
  const isMatte = (material: MeshStandardNodeMaterial) =>
    (material.setupLightingModel() as object) instanceof PhongLightingModel;

  settleGraphics({ ...computer, isPhone: true, memoryGb: 2 });
  expect(isMatte(new MeshStandardNodeMaterial())).toBe(true);
  expect(isMatte(new MeshPhysicalNodeMaterial())).toBe(false);
  const metal = new MeshStandardNodeMaterial();
  metal.metalnessNode = uniform(1).setName("metalOf");
  expect(compileWebGLShaders(new Mesh(new BoxGeometry(), metal)).fragmentShader).toContain("metalOf");

  settleGraphics(computer);
  expect(isMatte(new MeshStandardNodeMaterial())).toBe(false);
});
