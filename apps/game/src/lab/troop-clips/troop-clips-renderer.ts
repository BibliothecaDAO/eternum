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
import {
  loadTroopShieldEmblem,
  resolveTroopHeraldry,
  troopShieldEmblemKey,
  type TroopShieldEmblem,
} from "@/three/characters/clip-troops/troop-heraldry";
import { ModelLabEnvironment } from "@/three/debug/model-lab/model-lab-environment";
import { readModelLabSettings } from "@/three/debug/model-lab/model-lab-settings";
import type { RendererSurfaceLike } from "@/three/renderer-backend";
import { initializeRendererBackendRuntime } from "@/three/renderer-backend-runtime";
import { configureRendererColorOutput } from "@/three/renderer-color-output";
import { getContactShadowResources } from "@/three/utils/contact-shadow";
import { configureGltfTextureSupport } from "@/three/utils/gltf-loader";
import { SIDE_HEX } from "@/tokens";
import { isCoarsePointer } from "@/utils/pointer";

const TROOP_SPACING = 1.5;
const FACING_YAW = 0.24;
const CONTACT_SHADOW_LIFT = 0.02;

export const DEFAULT_SHIELD_EMBLEM: TroopShieldEmblem = {
  kind: "order",
  orderId: orders.find((order) => order.orderId > 0)!.orderId,
};
export const DEFAULT_CLOTH_COLOR = resolveTroopHeraldry({
  shieldEmblemOverride: DEFAULT_SHIELD_EMBLEM,
  fallbackColor: SIDE_HEX.own,
}).clothColor;

const LAB_TROOP_MODELS = Object.values(TroopType).map((type) => T1_CLIP_TROOP_MODELS[type]);

export interface TroopClipsStats {
  drawCalls: number;
  triangles: number;
}

export interface TroopClipsHandle {
  clips: readonly string[];
  play(clip: string): void;
  wear(headgear: Headgear): void;
  emblazon(emblem: TroopShieldEmblem | null): void;
  dye(color: string): void;
  getStats(): TroopClipsStats;
  dispose(): void;
}

interface LoopRenderer extends RendererSurfaceLike {
  setAnimationLoop(callback: (() => void) | null): void;
}

interface LabTroop {
  actor: ClipTroopActor;
  contactShadow: Mesh;
}

export async function mountTroopClipsLab(
  container: HTMLElement,
  signal: AbortSignal,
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
    configureGltfTextureSupport(rendererRuntime.renderer as Parameters<typeof configureGltfTextureSupport>[0]);
    mountCanvas(container, renderer.domElement);

    await environment.update(readModelLabSettings(new URLSearchParams("family=knight&biome=grassland")));
    signal.throwIfAborted();

    const loadedTemplates = await Promise.all(LAB_TROOP_MODELS.map(loadClipTroopTemplate));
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

    let activeEmblemKey = "";
    const play = (clip: string) => troops.forEach((troop) => troop.actor.play(clip));
    const wear = (headgear: Headgear) => troops.forEach((troop) => troop.actor.wear(headgear));
    const emblazon = (emblem: TroopShieldEmblem | null) => {
      const nextKey = troopShieldEmblemKey(emblem ?? undefined);
      activeEmblemKey = nextKey;
      if (!emblem) {
        troops.forEach((troop) => troop.actor.emblazon(null));
        return;
      }
      void loadTroopShieldEmblem(emblem)
        .then((artwork) => {
          if (disposed || activeEmblemKey !== nextKey) return;
          troops.forEach((troop) => troop.actor.emblazon(artwork ?? null));
        })
        .catch((cause: unknown) => {
          console.error(`[TroopClipsLab] Failed to load emblem ${nextKey}`, cause);
        });
    };
    emblazon(DEFAULT_SHIELD_EMBLEM);

    let lastFrameMs = performance.now();
    renderer.setAnimationLoop(() => {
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
