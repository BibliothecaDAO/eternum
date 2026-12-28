import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  HalfFloatType,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  type RenderTarget,
  Scene,
  Texture,
  type Camera,
  type Object3D,
} from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as world from "@/game-entry/world-interactive";
import * as frames from "@/utils/frame-or-timeout";
import { MapFinish } from "./map-finish";
import { createPipelineCompiler } from "./pipeline-compiler";
import type { RendererSurfaceLike } from "./renderer-backend";
import { createWebGPURendererBackend } from "./webgpu-renderer-backend";

describe("createPipelineCompiler", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("rejects with the renderer's failure when pipeline preparation fails", async () => {
    const failure = new Error("pipeline failed");
    const compile = createPipelineCompiler({
      getRenderer: () => ({
        compileAsync: async () => {
          throw failure;
        },
      }),
      getCamera: () => new PerspectiveCamera(),
    });
    await expect(compile(new Group(), new Scene())).rejects.toBe(failure);
  });
  it("compiles the object against the target scene with the live renderer and camera", async () => {
    const compileAsync = vi.fn(async () => undefined);
    const camera = new PerspectiveCamera();
    const scene = new Scene();
    const object = new Group();
    const compile = createPipelineCompiler({ getRenderer: () => ({ compileAsync }), getCamera: () => camera });

    await compile(object, scene);

    expect(compileAsync).toHaveBeenCalledWith(object, camera, scene, undefined);
  });

  it("tells how much of the object's programs is ready", async () => {
    const compile = createPipelineCompiler({
      getRenderer: () => ({
        compileAsync: async (_object, _camera, _scene, onProgress) =>
          [1, 4].forEach((loaded) => onProgress?.({ loaded, total: 4 })),
      }),
      getCamera: () => new PerspectiveCamera(),
    });
    const told: number[] = [];
    await compile(new Group(), new Scene(), (share) => told.push(share));
    expect(told).toEqual([0.25, 1]);
  });

  it("says a compile blocks frames only on a WebGL backend without parallel shader compile", () => {
    const blocksFramesOn = (backend: { isWebGPUBackend?: boolean; parallel?: unknown }) =>
      createPipelineCompiler({
        getRenderer: () => ({ compileAsync: async () => undefined, backend }),
        getCamera: () => new PerspectiveCamera(),
      }).blocksFrames?.();

    expect(blocksFramesOn({ isWebGPUBackend: false, parallel: null })).toBe(true);
    expect(blocksFramesOn({ isWebGPUBackend: false, parallel: { COMPLETION_STATUS_KHR: 0x91b1 } })).toBe(false);
    expect(blocksFramesOn({ isWebGPUBackend: true })).toBe(false);
  });

  it("resolves without a renderer that cannot precompile", async () => {
    const compile = createPipelineCompiler({ getRenderer: () => undefined, getCamera: () => new PerspectiveCamera() });
    await expect(compile(new Group(), new Scene())).resolves.toBeUndefined();
  });

  it("serializes whole-model preparation across compiler owners sharing one renderer", async () => {
    const pending: Array<() => void> = [];
    const compileAsync = vi.fn(() => new Promise<void>((resolve) => pending.push(resolve)));
    const renderer = { compileAsync };
    const camera = new PerspectiveCamera();
    const firstCompiler = createPipelineCompiler({ getRenderer: () => renderer, getCamera: () => camera });
    const secondCompiler = createPipelineCompiler({ getRenderer: () => renderer, getCamera: () => camera });
    const first = new Group().add(new Mesh(), new Mesh());
    const second = new Group().add(new Mesh(), new Mesh());
    const scene = new Scene();
    const firstDone = firstCompiler(first, scene);
    const secondDone = secondCompiler(second, scene);
    await vi.waitFor(() => expect(compileAsync).toHaveBeenCalledTimes(1));
    expect(compileAsync).toHaveBeenLastCalledWith(first, camera, scene, undefined);
    pending.shift()!();
    await firstDone;
    await vi.waitFor(() => expect(compileAsync).toHaveBeenCalledTimes(2));
    expect(compileAsync).toHaveBeenLastCalledWith(second, camera, scene, undefined);
    pending.shift()!();
    await secondDone;
  });

  it("propagates a failed preparation and still prepares the next queued model", async () => {
    const error = new Error("compile failed");
    const compileAsync = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(undefined);
    const renderer = { compileAsync };
    const compile = createPipelineCompiler({ getRenderer: () => renderer, getCamera: () => new PerspectiveCamera() });
    const failed = compile(new Group().add(new Mesh(), new Mesh()), new Scene());
    const next = compile(new Group(), new Scene());
    await expect(failed).rejects.toBe(error);
    await expect(next).resolves.toBeUndefined();
    expect(compileAsync).toHaveBeenCalledTimes(2);
  });

  it("keeps groups with lights or nested objects intact", async () => {
    const compileAsync = vi.fn(async (_object: Object3D) => undefined);
    const compile = createPipelineCompiler({
      getRenderer: () => ({ compileAsync }),
      getCamera: () => new PerspectiveCamera(),
    });
    const model = new Group().add(new Mesh(), new PointLight());
    await compile(model, new Scene());
    expect(compileAsync.mock.calls[0][0]).toBe(model);
    const nested = new Group().add(new Group().add(new Mesh()), new Mesh());
    await compile(nested, new Scene());
    expect(compileAsync.mock.calls[1][0]).toBe(nested);
  });

  it("prepares the opening scene with the same visibility and culling as its first draw", async () => {
    const scene = new Scene();
    const land = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    const effect = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: new Texture() }));
    const sleeping = new Group().add(effect);
    sleeping.visible = false;
    scene.add(land, sleeping);
    const drawn: Object3D[] = [];
    const initTexture = vi.fn();
    const renderer = {
      initTexture,
      compileAsync: async (root: Object3D) => {
        root.traverseVisible((object) => {
          if (object instanceof Mesh && object.frustumCulled) drawn.push(object);
        });
      },
    };
    const compile = createPipelineCompiler({ getRenderer: () => renderer, getCamera: () => new PerspectiveCamera() });
    await compile(scene, scene);
    expect(drawn).toEqual([land]);
    expect(initTexture).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "prepares every hidden draw once without exposing the live pool (blocking %s)",
    async (blocking) => {
      const scene = new Scene();
      const first = new Mesh(new BoxGeometry());
      const pool = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
      pool.count = 0;
      const drops = new Points(new BoxGeometry());
      const route = new LineSegments(new BoxGeometry());
      const hidden = new Group().add(pool, drops, new Mesh(new BufferGeometry()));
      hidden.visible = false;
      route.visible = false;
      scene.add(first, hidden, route);
      const prepared: BufferGeometry[] = [];
      const renderer = {
        backend: { parallel: !blocking },
        compileAsync: async (root: Object3D) => {
          expect(hidden.visible).toBe(false);
          expect(route.visible).toBe(false);
          root.traverseVisible((object) => {
            if (object instanceof Mesh || object instanceof Points || object instanceof LineSegments)
              prepared.push(object.geometry);
          });
        },
      };
      const opened = vi.spyOn(world, "afterWorldInteractive").mockImplementation(() => {});
      const frame = vi.spyOn(frames, "afterFrameIsDrawn").mockResolvedValue();
      const compile = createPipelineCompiler({ getRenderer: () => renderer, getCamera: () => new PerspectiveCamera() });
      await compile(scene, scene);
      expect(prepared).toEqual(blocking ? [first.geometry, pool.geometry] : [first.geometry]);
      expect(opened).toHaveBeenCalledOnce();
      opened.mock.calls[0]![0]();
      await vi.waitFor(() => expect(prepared).toHaveLength(4));
      expect(prepared).toEqual([first.geometry, pool.geometry, drops.geometry, route.geometry]);
      expect(frame).toHaveBeenCalledTimes(blocking ? 2 : 3);
    },
  );

  it("initializes every unique texture and temporarily disables frustum culling and restores flags", async () => {
    const sharedMap = new Texture();
    const normalMap = new Texture();
    const matA = new MeshStandardMaterial({ map: sharedMap, normalMap });
    const matB = new MeshStandardMaterial({ map: sharedMap });
    const meshA = new Mesh(new BoxGeometry(), matA);
    const meshB = new Mesh(new BoxGeometry(), [matB]);
    meshA.frustumCulled = true;
    meshB.frustumCulled = true;
    meshB.visible = false;
    const root = new Group().add(meshA, meshB);

    const initTexture = vi.fn();
    let cullingDuringCompile: boolean[] = [];
    let visibilityDuringCompile: boolean[] = [];
    const compileAsync = vi.fn(async () => {
      cullingDuringCompile = [meshA.frustumCulled, meshB.frustumCulled];
      visibilityDuringCompile = [meshA.visible, meshB.visible];
    });
    const compile = createPipelineCompiler({
      getRenderer: () => ({ compileAsync, initTexture }),
      getCamera: () => new PerspectiveCamera(),
    });

    await compile(root, new Scene());

    expect(initTexture).toHaveBeenCalledTimes(2);
    expect(initTexture).toHaveBeenCalledWith(sharedMap);
    expect(initTexture).toHaveBeenCalledWith(normalMap);
    expect(cullingDuringCompile).toEqual([false, false]);
    expect(visibilityDuringCompile).toEqual([true, true]);
    expect(meshA.frustumCulled).toBe(true);
    expect(meshB.frustumCulled).toBe(true);
    expect(meshB.visible).toBe(false);
  });

  it.each(["scene", "model"])(
    "skips empty placeholders and reveals hidden geometry only for a standalone model (%s)",
    async (kind) => {
      const emptyHiddenMesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ vertexColors: true }));
      emptyHiddenMesh.visible = false;
      const emptyVisibleMesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial());
      emptyVisibleMesh.visible = true;
      const zeroCountGeometry = new BufferGeometry();
      zeroCountGeometry.setAttribute("position", new BufferAttribute(new Float32Array(0), 3));
      const zeroCountLine = new LineSegments(zeroCountGeometry, new LineBasicMaterial());
      zeroCountLine.visible = false;

      const populatedHiddenMesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
      populatedHiddenMesh.visible = false;
      const populatedInstanced = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 2);
      populatedInstanced.count = 0;
      populatedInstanced.visible = false;
      const pointGeometry = new BufferGeometry();
      pointGeometry.setAttribute("position", new BufferAttribute(new Float32Array(6), 3));
      pointGeometry.setDrawRange(0, 0);
      const populatedPoints = new Points(pointGeometry, new PointsMaterial());
      populatedPoints.visible = false;

      const scene = new Scene();
      scene.add(
        emptyHiddenMesh,
        emptyVisibleMesh,
        zeroCountLine,
        populatedHiddenMesh,
        populatedInstanced,
        populatedPoints,
      );

      let duringCompile: Record<string, boolean> = {};
      const compile = createPipelineCompiler({
        getRenderer: () => ({
          compileAsync: async () => {
            duringCompile = {
              emptyHiddenMesh: emptyHiddenMesh.visible,
              emptyVisibleMesh: emptyVisibleMesh.visible,
              zeroCountLine: zeroCountLine.visible,
              populatedHiddenMesh: populatedHiddenMesh.visible,
              populatedInstanced: populatedInstanced.visible,
              populatedPoints: populatedPoints.visible,
            };
          },
        }),
        getCamera: () => new PerspectiveCamera(),
      });

      await compile(scene, kind === "scene" ? scene : new Scene());

      expect(duringCompile).toEqual({
        emptyHiddenMesh: false,
        emptyVisibleMesh: false,
        zeroCountLine: false,
        populatedHiddenMesh: kind === "model",
        populatedInstanced: kind === "model",
        populatedPoints: kind === "model",
      });
      expect(emptyHiddenMesh.visible).toBe(false);
      expect(emptyVisibleMesh.visible).toBe(true);
      expect(zeroCountLine.visible).toBe(false);
      expect(populatedHiddenMesh.visible).toBe(false);
      expect(populatedInstanced.visible).toBe(false);
      expect(populatedPoints.visible).toBe(false);
    },
  );

  it("renders live frames to the screen without overrideMaterial while compileAsync is paused mid-await", async () => {
    vi.stubGlobal("window", { innerWidth: 1440, innerHeight: 900 });
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        onload: (() => void) | null = null;
      },
    );

    const scene = new Scene();
    const overlayScene = new Scene();
    overlayScene.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
    const camera = new PerspectiveCamera();
    const caster = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    const model = new Group().add(caster);

    let activeTarget: unknown = null;
    let activeMRT: unknown = null;
    const releaseCompile: Array<() => void> = [];
    const observedOverlays: Array<{ target: unknown; mrt: unknown; overrideMaterial: unknown }> = [];
    const renderer = {
      autoClear: false,
      samples: 1,
      reversedDepthBuffer: false,
      shadowMap: { enabled: true, type: 1 },
      toneMapping: 0,
      toneMappingExposure: 1,
      domElement: {} as HTMLCanvasElement,
      info: {
        reset: vi.fn(),
        render: { calls: 0, triangles: 0 },
        memory: { geometries: 0, textures: 0 },
      },
      clear: vi.fn(),
      clearDepth: vi.fn(),
      dispose: vi.fn(),
      init: vi.fn(async () => undefined),
      backend: {},
      debug: { onNodeBuilderCreated: null },
      render: vi.fn((renderedScene: Object3D) => {
        observedOverlays.push({
          target: activeTarget,
          mrt: activeMRT,
          overrideMaterial: (renderedScene as Scene).overrideMaterial,
        });
      }),
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      getOutputBufferType: () => HalfFloatType,
      getRenderTarget: () => activeTarget as RenderTarget | null,
      setRenderTarget: (target: unknown) => {
        activeTarget = target;
      },
      getMRT: () => activeMRT,
      setMRT: (mrtNode: unknown) => {
        activeMRT = mrtNode;
      },
      initTexture: vi.fn(),
      compileAsync: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            releaseCompile.push(resolve);
          }),
      ),
    };

    const observedFrames: Array<{ target: unknown; mrt: unknown; overrideMaterial: unknown }> = [];
    const finish = new MapFinish(renderer as unknown as RendererSurfaceLike);
    const wrappedFinish = {
      compileObjectAsync: (object: Object3D, viewer: Camera, targetScene: Scene) =>
        finish.compileObjectAsync(object, viewer, targetScene),
      render: (shown: Object3D) => {
        observedFrames.push({
          target: activeTarget,
          mrt: activeMRT,
          overrideMaterial: (shown as Scene).overrideMaterial,
        });
      },
      dispose: () => finish.dispose(),
    };

    const backend = createWebGPURendererBackend(
      {
        isMobileDevice: false,
        pixelRatio: 1,
        settleGraphics: () => {},
        requestedMode: "webgpu-auto",
      },
      {
        createRenderer: async () => ({ renderer }),
        createFinish: () => wrappedFinish,
      },
    );
    await backend.initialize();

    const compile = createPipelineCompiler({
      getRenderer: () => backend.renderer,
      getCamera: () => camera,
      compileObjectAsync: (object, viewer, targetScene) => backend.compileObjectAsync!(object, viewer, targetScene),
    });

    const compilation = compile(model, scene);

    const overlayPasses = [{ scene: overlayScene, camera }];

    await vi.waitFor(() => expect(releaseCompile).toHaveLength(1));
    const mainCompileTarget = activeTarget;
    const mainCompileMRT = activeMRT;
    expect(mainCompileTarget).toBeNull();
    expect(mainCompileMRT).toBeNull();
    backend.renderFrame({ mainScene: scene, mainCamera: camera, overlayPasses });
    expect(observedFrames[0]).toEqual({ target: null, mrt: null, overrideMaterial: null });
    expect(observedOverlays[0]).toEqual({ target: null, mrt: null, overrideMaterial: null });
    expect(activeTarget).toBe(mainCompileTarget);
    expect(activeMRT).toBe(mainCompileMRT);
    releaseCompile.shift()!();

    await compilation;
    expect(activeTarget).toBeNull();
    expect(activeMRT).toBeNull();
    expect(scene.overrideMaterial).toBeNull();

    backend.dispose();
  });
});
