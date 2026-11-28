import { TroopType, orders } from "@bibliothecadao/types";
import { Color, Mesh, PCFShadowMap, PerspectiveCamera, Scene } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { env } from "../../../env";
import {
  ClipTroopActor,
  loadClipTroopTemplate,
  type ClipTroopTemplate,
  type Headgear,
} from "@/three/characters/clip-troops/clip-troop-actor";
import { T1_CLIP_TROOP_MODELS } from "@/three/characters/clip-troops/clip-troop-models";
import { ModelLabEnvironment } from "@/three/debug/model-lab/model-lab-environment";
import { readModelLabSettings } from "@/three/debug/model-lab/model-lab-settings";
import type { RendererSurfaceLike } from "@/three/renderer-backend";
import { initializeRendererBackendRuntime } from "@/three/renderer-backend-runtime";
import { configureRendererColorOutput } from "@/three/renderer-color-output";
import { loadOrderArtwork } from "@/three/structures/settlement-appearance";
import { getContactShadowResources } from "@/three/utils/contact-shadow";
import { configureGltfTextureSupport } from "@/three/utils/gltf-loader";
import { SIDE_HEX } from "@/tokens";
import { isCoarsePointer } from "@/utils/pointer";

const TROOP_SPACING = 1.5;
const FACING_YAW = 0.24;
const CONTACT_SHADOW_LIFT = 0.02;

/** The order whose emblem the shields carry when the lab opens. */
export const DEFAULT_SHIELD_ORDER = orders[0].orderId;
/** The colour the troops' cloth is dyed when the lab opens: the lab's troops are the viewer's own. */
export const DEFAULT_CLOTH_COLOR = SIDE_HEX.own;

/** The troops stand in the order the catalog names their types. */
const LAB_TROOP_MODELS = Object.values(TroopType).map((type) => T1_CLIP_TROOP_MODELS[type]);

export interface TroopClipsStats {
  drawCalls: number;
  triangles: number;
}

export interface TroopClipsHandle {
  /** Every clip name the loaded troops carry, in the order they were first met. */
  clips: readonly string[];
  play(clip: string): void;
  /** Puts this head piece on every troop that carries a choice; a troop with a single piece keeps it. */
  wear(headgear: Headgear): void;
  /** Draws this order's emblem on every shield, or leaves the shields bare when there is none. */
  emblazon(orderId: number | null): void;
  /** Dyes every troop's cloth this colour, as the map dyes it its owner's. */
  dye(color: string): void;
  getStats(): TroopClipsStats;
  dispose(): void;
}

interface LoopRenderer extends RendererSurfaceLike {
  setAnimationLoop(callback: (() => void) | null): void;
}

interface LabTroop {
  actor: ClipTroopActor;
  /** Kept beside the troop, not inside it: its resources are shared and must outlive the troop. */
  contactShadow: Mesh;
}

export async function mountTroopClipsLab(
  container: HTMLElement,
  signal: AbortSignal,
  /** Called once every troop has finished a one-off clip and stands at rest again. */
  onAllResting: () => void,
): Promise<TroopClipsHandle> {
  const rendererRuntime = await initializeRendererBackendRuntime({
    envBuildMode: env.VITE_PUBLIC_RENDERER_BUILD_MODE,
    isMobileDevice: isCoarsePointer(),
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    postProcessing: true,
    search: window.location.search,
  });
  const renderer = rendererRuntime.renderer as LoopRenderer;
  const scene = new Scene();
  // The environment's atmosphere takes its sky from the background the scene already has.
  scene.background = new Color(0x819997);
  const environment = new ModelLabEnvironment(scene);
  const templates: ClipTroopTemplate[] = [];
  const troops: LabTroop[] = [];
  let controls: OrbitControls | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let disposed = false;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    renderer.setAnimationLoop(null);
    resizeObserver?.disconnect();
    controls?.dispose();
    troops.forEach((troop) => troop.actor.dispose());
    templates.forEach((template) => template.dispose());
    environment.dispose();
    rendererRuntime.backend.dispose();
  };

  try {
    signal.throwIfAborted();
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    configureRendererColorOutput(renderer);
    // A KTX2-compressed troop can only be decoded once the loader knows the renderer.
    configureGltfTextureSupport(rendererRuntime.renderer as Parameters<typeof configureGltfTextureSupport>[0]);
    mountCanvas(container, renderer.domElement);

    await environment.update(readModelLabSettings(new URLSearchParams("family=knight&biome=grassland")));
    signal.throwIfAborted();

    const [loadedTemplates, orderArtwork] = await Promise.all([
      Promise.all(LAB_TROOP_MODELS.map(loadClipTroopTemplate)),
      loadOrderArtwork(),
    ]);
    signal.throwIfAborted();
    templates.push(...loadedTemplates);
    const reportRest = () => {
      if (troops.every((troop) => troop.actor.isResting)) onAllResting();
    };
    templates.forEach((template, slot) => {
      const x = (slot - (templates.length - 1) / 2) * TROOP_SPACING;
      const troop = standTroop(template, x, environment.terrain.sampleHeight(x, 0), reportRest);
      troops.push(troop);
      scene.add(troop.actor.object, troop.contactShadow);
    });

    const camera = new PerspectiveCamera(34, 1, 0.1, 120);
    const groundY = environment.terrain.sampleHeight(0, 0);
    camera.position.set(0, groundY + 1.5, 4.6);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 1.4;
    controls.maxDistance = 16;
    controls.target.set(0, groundY + 0.55, 0);

    const fitToContainer = () => {
      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resizeObserver = new ResizeObserver(fitToContainer);
    resizeObserver.observe(container);
    fitToContainer();

    const play = (clip: string) => troops.forEach((troop) => troop.actor.play(clip));
    const wear = (headgear: Headgear) => troops.forEach((troop) => troop.actor.wear(headgear));
    const emblazon = (orderId: number | null) => {
      const artwork = orderId === null ? null : orderArtwork[orders.findIndex((order) => order.orderId === orderId)];
      troops.forEach((troop) => troop.actor.emblazon(artwork));
    };
    emblazon(DEFAULT_SHIELD_ORDER);

    let lastFrameMs = performance.now();
    renderer.setAnimationLoop(() => {
      // Without a reset the counters add up frame after frame instead of reading one frame.
      renderer.info.reset();
      const now = performance.now();
      const deltaSeconds = Math.min((now - lastFrameMs) / 1000, 0.05);
      lastFrameMs = now;
      troops.forEach((troop) => troop.actor.update(deltaSeconds));
      environment.frame(deltaSeconds, controls!.target, "day");
      controls!.update();
      renderer.render(scene, camera);
    });

    return {
      clips: [...new Set(troops.flatMap((troop) => troop.actor.clipNames))],
      play,
      wear,
      emblazon,
      dye: (color) => troops.forEach((troop) => troop.actor.dye(color)),
      getStats: () => ({
        // `calls` counts render passes since the renderer was made; `drawCalls` is the frame's own count.
        drawCalls: renderer.info.render.drawCalls ?? renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      }),
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

function mountCanvas(container: HTMLElement, canvas: HTMLCanvasElement): void {
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  container.replaceChildren(canvas);
}

function standTroop(template: ClipTroopTemplate, x: number, groundY: number, onRest: () => void): LabTroop {
  const actor = new ClipTroopActor(template, onRest);
  actor.object.position.set(x, groundY, 0);
  actor.object.rotation.y = FACING_YAW;
  actor.setCastShadow(true);
  actor.dye(DEFAULT_CLOTH_COLOR);
  const { geometry, material } = getContactShadowResources();
  const contactShadow = new Mesh(geometry, material);
  contactShadow.scale.setScalar(template.model.contactShadowWidth);
  contactShadow.position.set(x, groundY + CONTACT_SHADOW_LIFT, 0);
  return { actor, contactShadow };
}
