import "./static-model-lineup.css";
import { Color, Matrix4, Mesh, PerspectiveCamera, Scene, Vector3 } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { initializeProceduralCharacterRendererRuntime } from "../../characters/procedural-character-renderer-runtime";
import { CAMERA_CONFIG, LOCAL_CAMERA_ZOOM } from "../../constants/rendering";
import { resetGameEnd } from "../../effects/endgame/state";
import InstancedModel from "../../managers/instanced-model";
import { configureRendererColorOutput } from "../../renderer-color-output";
import { gltfLoader } from "../../utils/utils";
import { ModelLabEnvironment } from "./model-lab-environment";
import { readModelLabSettings } from "./model-lab-settings";
import { FrontierModel, frontierModelKind } from "../../structures/frontier-model";
import {
  RIGGED_BEAST_LIST,
  RiggedBeastActor,
  disposeRiggedTemplate,
  riggedBeastHeight,
} from "../../structures/rigged-beasts";
import { RewardTileModel } from "../../rewards/reward-tile-model";
import { isWonderModelPath } from "../../structures/realm-design";
import { SettlementModel } from "../../structures/settlement-model";
import { HEX_SIZE, RiftModelPath, isRealmModelPath, isSettlementModelPath } from "../../constants/scene-constants";
import { bakeLineupTransforms } from "./bake-lineup-transforms";
import {
  resolveWorldmapCameraFieldOfViewDegrees,
  resolveWorldmapCameraPitchRadians,
  WORLDMAP_CAMERA_ZOOM,
} from "../../scenes/worldmap-camera-view-profile";

export interface LineupAsset {
  label: string;
  position?: { x: number; z: number };
  parts: readonly { path: string; scale?: number; z?: number; y?: number }[];
}
export interface LineupSettings {
  distance: number;
  focus: "lineup" | number;
  yaw: number;
  lighting: "day" | "sunset";
  camera?: "worldmap";
}

const HEX_APOTHEM = (HEX_SIZE * Math.sqrt(3)) / 2;
const isWithinPointyHex = (dx: number, dz: number) =>
  Math.abs(dx) <= HEX_APOTHEM && Math.abs(dx) + Math.sqrt(3) * Math.abs(dz) <= 2 * HEX_APOTHEM;

/** The same instancing, materials, terrain and lighting as the game, at scale one. */
export async function mountStaticLineup(
  container: HTMLElement,
  settings: LineupSettings,
  signal: AbortSignal,
  lineup: readonly LineupAsset[],
) {
  resetGameEnd();
  delete container.dataset.lineupRendered;
  const initialized = await initializeProceduralCharacterRendererRuntime({ pixelRatioCap: 1.5, preloadPhysics: false });
  const renderer = initialized.rendererRuntime.renderer;
  configureRendererColorOutput(renderer);
  renderer.shadowMap.enabled = true;
  const scene = new Scene();
  scene.background = new Color(0x819997);
  const environment = new ModelLabEnvironment(scene);
  const camera = new PerspectiveCamera(CAMERA_CONFIG.fov, 1, 0.1, 150);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 3;
  controls.maxDistance = settings.camera === "worldmap" ? WORLDMAP_CAMERA_ZOOM.maxDistance : 35;
  const models: Array<InstancedModel | RewardTileModel> = [];
  const batches = new Map<string, { model: InstancedModel | RewardTileModel; count: number; parts: number[] }>();
  const riggedTemplates = new Map<string, GLTF>();
  const riggedParts: Array<{
    path: string;
    scale: number;
    z: number;
    y: number;
    slot: number;
    partIndex: number;
    actor: RiggedBeastActor;
  }> = [];
  const positions: Vector3[] = [];
  const heights: number[] = [];
  const parts: {
    path: string;
    scale: number;
    z: number;
    y: number;
    slot: number;
    model: InstancedModel | RewardTileModel;
    index: number;
    partIndex: number;
  }[] = [];
  let totalParts = 0;
  container.classList.add("model-lineup");
  const labels = lineup.map((asset) => {
    if (!asset.label) return null;
    const label = document.createElement("div");
    label.className = "model-lineup-label";
    label.textContent = asset.label.replace(" · ", "\n");
    container.append(label);
    return label;
  });
  const projected = new Vector3();
  const placeLabels = () => {
    labels.forEach((label, index) => {
      if (!label) return;
      projected.copy(positions[index]).project(camera);
      label.hidden = (current.focus !== "lineup" && current.focus !== index) || Math.abs(projected.z) > 1;
      label.style.left = `${((projected.x + 1) / 2) * container.clientWidth}px`;
      label.style.top = `${((1 - projected.y) / 2) * container.clientHeight + 18}px`;
    });
  };
  const drawnAssets = new Set<string>();
  const drawnParts = new Set<number>();
  const instanceMatrix = new Matrix4();
  const instancePosition = new Vector3();
  const isDrawnAtSlot = (part: (typeof parts)[number], slot: number) => {
    const mesh = part.model.instancedMeshes[0];
    if (!mesh) return false;
    mesh.getMatrixAt(part.index, instanceMatrix);
    instancePosition.setFromMatrixPosition(instanceMatrix).applyMatrix4(mesh.matrixWorld);
    return isWithinPointyHex(instancePosition.x - positions[slot].x, instancePosition.z - positions[slot].z);
  };
  let current = settings;
  let frame = 0;
  let last = performance.now();
  let disposed = false;
  let capturePending = true;
  const resize = () => {
    const { width, height } = container.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    labels.forEach((label) => label?.remove());
    controls.dispose();
    models.forEach((model) => model.dispose());
    riggedParts.forEach((part) => part.actor.dispose());
    riggedTemplates.forEach((template) => disposeRiggedTemplate(template.scene));
    environment.dispose();
    initialized.unitRuntime.dispose();
    initialized.rendererRuntime.backend.dispose();
    renderer.domElement.remove();
  };
  const update = (next: LineupSettings) => {
    current = next;
    capturePending = true;
    parts.forEach((part) => {
      const matrix = new Matrix4().makeRotationY((next.yaw * Math.PI) / 180);
      matrix.setPosition(positions[part.slot]);
      matrix.multiply(new Matrix4().makeTranslation(0, part.y, part.z));
      matrix.scale(new Vector3(part.scale, part.scale, part.scale));
      part.model.setMatrixAt(part.index, matrix);
    });
    const yawRad = (next.yaw * Math.PI) / 180;
    riggedParts.forEach((part) => {
      const sinYaw = Math.sin(yawRad);
      const cosYaw = Math.cos(yawRad);
      const worldPos = new Vector3(
        positions[part.slot].x + part.z * sinYaw,
        positions[part.slot].y + part.y,
        positions[part.slot].z + part.z * cosYaw,
      );
      part.actor.setPlacement(worldPos, yawRad, part.scale);
    });
    const x = next.focus === "lineup" ? 0 : positions[next.focus].x;
    const z = next.focus === "lineup" ? 0 : positions[next.focus].z;
    const height = next.focus === "lineup" ? 0.8 : heights[next.focus];
    controls.target.set(x, environment.terrain.sampleHeight(x, z) + height / 2, z);
    const pitch =
      next.camera === "worldmap" ? resolveWorldmapCameraPitchRadians(next.distance) : LOCAL_CAMERA_ZOOM.pitchRadians;
    camera.fov = next.camera === "worldmap" ? resolveWorldmapCameraFieldOfViewDegrees() : CAMERA_CONFIG.fov;
    camera.updateProjectionMatrix();
    camera.position
      .copy(controls.target)
      .add(new Vector3(0, Math.sin(pitch), Math.cos(pitch)).multiplyScalar(next.distance));
    controls.update();
  };
  try {
    signal.throwIfAborted();
    container.append(renderer.domElement);
    observer.observe(container);
    resize();
    await environment.update(readModelLabSettings(new URLSearchParams("family=knight&biome=grassland")));
    signal.throwIfAborted();
    for (const [slot, asset] of lineup.entries()) {
      const { x, z } = asset.position ?? { x: (slot - (lineup.length - 1) / 2) * Math.sqrt(3) * 1.5, z: 0 };
      positions.push(new Vector3(x, environment.terrain.sampleHeight(x, z), z));
      heights.push(0);
      for (const part of asset.parts) {
        const partIndex = totalParts++;
        const riggedSpec = RIGGED_BEAST_LIST.find((spec) => spec.path === part.path);
        if (riggedSpec) {
          let template = riggedTemplates.get(part.path);
          if (!template) {
            template = await gltfLoader.loadAsync(part.path);
            signal.throwIfAborted();
            riggedTemplates.set(part.path, template);
          }
          const actor = new RiggedBeastActor(template, riggedSpec.species, { castShadow: true });
          const scale = part.scale ?? 1;
          actor.setPlacement(positions[slot], 0, scale);
          scene.add(actor.root);
          actor.root.traverse((node) => {
            if (!(node instanceof Mesh)) return;
            const afterRender = node.onAfterRender;
            node.onAfterRender = (...args) => {
              afterRender.apply(node, args);
              drawnAssets.add(part.path);
              drawnParts.add(partIndex);
            };
          });
          heights[slot] = Math.max(heights[slot], riggedBeastHeight(riggedSpec.species, scale) + (part.y ?? 0));
          riggedParts.push({
            path: part.path,
            scale,
            z: part.z ?? 0,
            y: part.y ?? 0,
            slot,
            partIndex,
            actor,
          });
          continue;
        }
        let batch = batches.get(part.path);
        if (!batch) {
          const gltf = await gltfLoader.loadAsync(part.path);
          signal.throwIfAborted();
          bakeLineupTransforms(gltf.scene);
          const capacity = lineup.flatMap((entry) => entry.parts).filter((entry) => entry.path === part.path).length;
          const kind = frontierModelKind(part.path);
          const model = kind
            ? new FrontierModel(gltf, capacity, kind)
            : part.path === RiftModelPath
              ? new RewardTileModel(gltf, capacity)
              : isSettlementModelPath(part.path)
                ? new SettlementModel(
                    gltf,
                    capacity,
                    isRealmModelPath(part.path) ? "realm" : "village",
                    isWonderModelPath(part.path),
                  )
                : new InstancedModel(gltf, capacity, false, asset.label);
          models.push(model);
          if (model instanceof SettlementModel) {
            await model.prepare();
            for (let index = 0; index < capacity; index++) {
              if (model.kind === "realm") model.setOrderAt(index, 1);
              else model.setRelationshipAt(index, "owned");
              if (model.wonder) model.setWonderEntityAt(index, 1001 + index);
            }
          }
          batch = { model, count: 0, parts: [] };
          batches.set(part.path, batch);
          scene.add(model.group);
          const active = batch;
          model.instancedMeshes.forEach((mesh) => {
            const afterRender = mesh.onAfterRender;
            mesh.onAfterRender = (...args) => {
              afterRender.apply(mesh, args);
              drawnAssets.add(part.path);
              active.parts.forEach((index) => drawnParts.add(index));
            };
          });
        }
        heights[slot] = Math.max(heights[slot], batch.model.height * (part.scale ?? 1) + (part.y ?? 0));
        batch.parts.push(partIndex);
        const index = batch.count++;
        parts.push({
          path: part.path,
          scale: part.scale ?? 1,
          z: part.z ?? 0,
          y: part.y ?? 0,
          slot,
          model: batch.model,
          index,
          partIndex,
        });
        batch.model.setCount(batch.count);
      }
    }
    update(settings);
    const render = () => {
      if (signal.aborted || disposed) return;
      renderer.info.reset();
      const now = performance.now();
      const delta = Math.min((now - last) / 1000, 0.1);
      last = now;
      models.forEach((model) => model.updateAnimations(delta));
      riggedParts.forEach((part) => part.actor.update(delta, null, false));
      environment.frame(delta, controls.target, current.lighting);
      controls.update();
      drawnAssets.clear();
      drawnParts.clear();
      renderer.render(scene, camera);
      placeLabels();
      const selectionDrawn =
        current.focus === "lineup"
          ? drawnParts.size === totalParts
          : lineup[current.focus].parts.every((part) => drawnAssets.has(part.path));
      if (capturePending && selectionDrawn) {
        const { focus } = current;
        container.dataset.lineupRendered = JSON.stringify({
          ...current,
          models: totalParts,
          drawnAssets: [...drawnAssets],
          drawnParts: [...drawnParts],
          focusParts:
            focus === "lineup"
              ? null
              : [
                  ...parts.filter((part) => isDrawnAtSlot(part, focus)).map((part) => part.path),
                  ...riggedParts
                    .filter(
                      (part) =>
                        isWithinPointyHex(
                          part.actor.position.x - positions[focus].x,
                          part.actor.position.z - positions[focus].z,
                        ) && drawnParts.has(part.partIndex),
                    )
                    .map((part) => part.path),
                ],
          cameraDistance: camera.position.distanceTo(controls.target),
          cameraPosition: camera.position.toArray(),
          cameraTarget: controls.target.toArray(),
          fieldOfView: camera.fov,
          calls: renderer.info.render.drawCalls ?? renderer.info.render.calls,
        });
        capturePending = false;
      }
      frame = requestAnimationFrame(render);
    };
    render();
    return {
      dispose,
      update,
      assets: lineup.flatMap((asset) => asset.parts.map((part) => part.path)),
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
