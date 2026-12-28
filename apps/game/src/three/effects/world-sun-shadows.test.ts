import {
  DepthTexture,
  DirectionalLight,
  LessEqualCompare,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
} from "three";
import { vec3 } from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { BACKEND_LOOKS } from "../backend-looks";
import { settleGraphics } from "../render-profile";
import { compileWebGLShaders } from "../test-utils/compile-webgl-shader";
import { WEBGPU_GLOBALS, writeWebGPUShaders } from "../test-utils/compile-webgpu-shader";
import { colourDrawnBy } from "../test-utils/run-wgsl";
import { placeKeyLight } from "./key-light";
import { configureWorldSunShadows, fitSunShadowToView } from "./world-sun-shadows";

function mapCamera(distance: number, aspect: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(45, aspect, 0.1, 100);
  camera.position.set(0, distance * Math.sin(Math.PI / 3), distance * Math.cos(Math.PI / 3));
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  return camera;
}

function sunOverOrigin(): DirectionalLight {
  const light = new DirectionalLight();
  configureWorldSunShadows(light, true, 1024);
  placeKeyLight(new Vector3(), light.position, light.target.position);
  return light;
}

function groundInSunView(camera: PerspectiveCamera, light: DirectionalLight, x: number, y: number): Vector3 {
  const direction = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
  const ground = camera.position.clone().addScaledVector(direction, -camera.position.y / direction.y);
  return ground.applyMatrix4(light.shadow.camera.matrixWorldInverse);
}

const width = (light: DirectionalLight) => light.shadow.camera.right - light.shadow.camera.left;

describe("fitSunShadowToView", () => {
  it("covers every corner of the screen laid on the ground", () => {
    for (const [distance, aspect] of [
      [5, 16 / 9],
      [10, 390 / 844],
      [20, 16 / 9],
    ]) {
      const camera = mapCamera(distance, aspect);
      const light = sunOverOrigin();
      fitSunShadowToView(light, camera);
      const box = light.shadow.camera;
      for (const [x, y] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const corner = groundInSunView(camera, light, x, y);
        expect(corner.x).toBeGreaterThan(box.left);
        expect(corner.x).toBeLessThan(box.right);
        expect(corner.y).toBeGreaterThan(box.bottom);
        expect(corner.y).toBeLessThan(box.top);
        expect(-corner.z).toBeGreaterThan(box.near);
        expect(-corner.z).toBeLessThan(box.far);
      }
    }
  });

  it("covers less ground as the camera comes down, so each shadow texel is smaller", () => {
    const close = sunOverOrigin();
    const open = sunOverOrigin();
    const widest = sunOverOrigin();
    fitSunShadowToView(close, mapCamera(5, 16 / 9));
    fitSunShadowToView(open, mapCamera(10, 16 / 9));
    fitSunShadowToView(widest, mapCamera(20, 16 / 9));

    expect(width(close)).toBeLessThan(width(open) / 1.5);
    expect(width(open)).toBeLessThan(width(widest) / 1.5);
  });

  it("covers a narrower box on a phone held upright than on a desktop", () => {
    const phone = sunOverOrigin();
    const desktop = sunOverOrigin();
    fitSunShadowToView(phone, mapCamera(10, 390 / 844));
    fitSunShadowToView(desktop, mapCamera(10, 16 / 9));

    expect(width(phone)).toBeLessThan(width(desktop));
  });
});

const COMPUTER = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: false };

afterEach(() => void settleGraphics(COMPUTER));

const ANDROID = "Linux; Android 14";

const groundUnder = ({ shadow }: DirectionalLight, at = new Vector3(0.5, 0.5, 0.5)): Mesh => {
  const depthTexture = new DepthTexture(512, 512);
  depthTexture.compareFunction = LessEqualCompare;
  const material = new MeshBasicNodeMaterial();
  const lit = shadow.filterNode!({ depthTexture, shadowCoord: vec3(at.x, at.y, at.z), shadow, depthLayer: 0 });
  material.colorNode = vec3(lit as Node<"float">);
  return new Mesh(new PlaneGeometry(), material);
};

describe("configureWorldSunShadows", () => {
  it("reads the shadow once for each pixel at Low, and leaves the renderer's soft edge to the other qualities", () => {
    settleGraphics(COMPUTER);
    expect(sunOverOrigin().shadow.filterNode).toBeNull();

    settleGraphics({ ...COMPUTER, isPhone: true, memoryGb: 2 });
    const { fragmentShader } = compileWebGLShaders(groundUnder(sunOverOrigin()));
    expect(fragmentShader.match(/ texture\(/g)).toHaveLength(1);
  });

  const writtenOnWebGPU = async (userAgent: string, at?: Vector3): Promise<string> => {
    for (const [name, value] of Object.entries(WEBGPU_GLOBALS)) vi.stubGlobal(name, value);
    vi.stubGlobal("navigator", { userAgent });
    onTestFinished(() => void vi.unstubAllGlobals());
    settleGraphics({ ...COMPUTER, isPhone: true, memoryGb: 2 });
    return (await writeWebGPUShaders(groundUnder(sunOverOrigin(), at), new Scene())).join("\n");
  };

  it.each([
    { on: "a computer", userAgent: "X11; Linux x86_64", read: "textureSampleCompare(" },
    { on: "an Android phone", userAgent: ANDROID, read: "textureGather(" },
  ])("reads the shadow once for each pixel at Low on WebGPU, on $on", async ({ userAgent, read }) => {
    const written = await writtenOnWebGPU(userAgent);
    expect(written.match(/texture(Sample|Gather|Load)\w*\(/g)).toEqual([read]);
  });

  it.each([
    { from: "on the shaded texel", across: 0, up: 0, lit: 0 },
    { from: "a quarter to its right", across: 0.25, up: 0, lit: 0.25 },
    { from: "halfway to its left", across: -0.5, up: 0, lit: 0.5 },
    { from: "three quarters above it", across: 0, up: 0.75, lit: 0.75 },
    { from: "a quarter below it", across: 0, up: -0.25, lit: 0.25 },
    { from: "halfway to its corner", across: 0.5, up: 0.5, lit: 0.75 },
    { from: "on the next texel", across: 1, up: 0, lit: 1 },
  ])("fades an Android phone's shadow edge at Low on WebGPU: $from, $lit lit", async ({ across, up, lit }) => {
    const size = 4;
    const shaded = { column: 1, row: 1 };
    const depthAt = (column: number, row: number) => (column === shaded.column && row === shaded.row ? 0.25 : 1);
    const at = new Vector3((shaded.column + across + 0.5) / size, (shaded.row + up + 0.5) / size, 0.5);
    const written = await writtenOnWebGPU(ANDROID, at);
    const [, mapSize] = /(\w+) : vec2<f32>/.exec(written)!;
    const drawn = colourDrawnBy(
      written,
      { [`object.${mapSize}`]: [size, size], nodeUniform0: [], nodeUniform0_sampler: [] },
      {
        textureGather: (_, __, [u, v]) => {
          const column = Math.floor(u! * size - 0.5);
          const row = Math.floor(v! * size - 0.5);
          return [
            depthAt(column, row + 1),
            depthAt(column + 1, row + 1),
            depthAt(column + 1, row),
            depthAt(column, row),
          ];
        },
      },
    );
    expect(drawn).toEqual([lit, lit, lit, 1]);
  });
});
