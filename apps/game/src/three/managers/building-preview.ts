import { BUILDINGS_GROUPS, PREVIEW_BUILD_COLOR_VALID } from "@/three/constants";
import { HoverSound } from "@/three/sound/hover-sound";
import { ResourceIdToMiningType } from "@bibliothecadao/eternum";
import { BuildingType, getProducedResource, ResourceMiningTypes } from "@bibliothecadao/types";
import * as THREE from "three";
import type { PipelineCompiler } from "../pipeline-compiler";
import { BUILDING_TEMPLATE_YAW } from "../scenes/hexception-models";
import { holdPartHeadings } from "../structures/held-heading";

interface BuildingPreviewSource {
  cacheKey: string;
  load(): Promise<THREE.Group | null>;
}

interface GhostPlace {
  position: THREE.Vector3;
  turnY: number;
}

type ResolveBuildingPreviewSource = (
  group: BUILDINGS_GROUPS,
  building: BuildingType | ResourceMiningTypes,
) => BuildingPreviewSource | null;

export class BuildingPreview {
  private previewBuilding: { type: BuildingType } | null = null;
  private readonly modelPromises = new Map<string, Promise<THREE.Group | null>>();
  private readonly models = new Map<string, THREE.Group>();
  private places: GhostPlace[] = [];
  private readonly copies: THREE.Group[] = [];
  private readonly hoverSound = new HoverSound();
  private isDisposed = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly resolveSource: ResolveBuildingPreviewSource,
    /**
     * A ghost's materials are its own clones, which no building has drawn: their pipelines are prepared before it joins
     * the scene, or the frame that first draws it (the one that shows a demolished plot empty) stalls on them.
     */
    private readonly compilePipelines: PipelineCompiler,
  ) {}

  public getBuildingModel(
    group: BUILDINGS_GROUPS | null,
    building: BuildingType | ResourceMiningTypes | null,
  ): THREE.Group | null {
    if (!group || !building) {
      return null;
    }

    const source = this.resolveSource(group, building);
    return source ? (this.models.get(source.cacheKey) ?? null) : null;
  }

  public getBuildingType(): {
    buildingGroup: BUILDINGS_GROUPS | null;
    buildingType: BuildingType | ResourceMiningTypes | null;
  } {
    const building = this.previewBuilding;
    if (!building) {
      return { buildingGroup: null, buildingType: null };
    }

    const made = getProducedResource(building.type);
    const mine = made && ResourceIdToMiningType[made];
    return mine
      ? { buildingGroup: BUILDINGS_GROUPS.RESOURCES_MINING, buildingType: mine }
      : { buildingGroup: BUILDINGS_GROUPS.BUILDINGS, buildingType: building.type };
  }

  public setPreviewBuilding(building: { type: BuildingType }): void {
    if (this.isDisposed) {
      return;
    }

    this.clearPreviewBuilding();
    this.previewBuilding = building;

    const { buildingGroup, buildingType } = this.getBuildingType();
    if (!buildingGroup || !buildingType) {
      return;
    }

    void this.loadPreviewModel(buildingGroup, buildingType).then((model) => {
      if (!model || this.previewBuilding?.type !== building.type) {
        return;
      }
      this.standOnPlaces(model);
    });
  }

  public getPreviewBuilding(): { type: BuildingType } | null {
    return this.previewBuilding;
  }

  public clearPreviewBuilding(): void {
    const { buildingGroup, buildingType } = this.getBuildingType();
    const model = this.getBuildingModel(buildingGroup, buildingType);
    model?.parent?.remove(model);
    this.copies.splice(0).forEach((copy) => copy.removeFromParent());
    this.previewBuilding = null;
  }

  public setBuildingPlaces(places: GhostPlace[]): void {
    if (!this.previewBuilding) {
      return;
    }

    if (places.some((place, index) => !this.places[index]?.position.equals(place.position))) this.hoverSound.play();
    this.places = places.map(({ position, turnY }) => ({ position: position.clone(), turnY }));
    const { buildingGroup, buildingType } = this.getBuildingType();
    const model = this.getBuildingModel(buildingGroup, buildingType);
    if (model) this.standOnPlaces(model);
  }

  private standOnPlaces(model: THREE.Group): void {
    while (this.copies.length < this.places.length - 1) this.copies.push(model.clone(true));
    this.copies.splice(Math.max(0, this.places.length - 1)).forEach((copy) => copy.removeFromParent());
    [model, ...this.copies].forEach((ghost, index) => {
      const place = this.places[index];
      if (place) standOnPlace(ghost, place);
      if (!ghost.parent) this.scene.add(ghost);
    });
  }

  public dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.isDisposed = true;
    this.clearPreviewBuilding();
    this.models.forEach(disposePreviewModel);
    this.models.clear();
    this.modelPromises.clear();
    this.places = [];
  }

  private loadPreviewModel(
    group: BUILDINGS_GROUPS,
    building: BuildingType | ResourceMiningTypes,
  ): Promise<THREE.Group | null> {
    const source = this.resolveSource(group, building);
    if (!source) {
      return Promise.resolve(null);
    }

    const loaded = this.models.get(source.cacheKey);
    if (loaded) {
      return Promise.resolve(loaded);
    }

    const pending = this.modelPromises.get(source.cacheKey);
    if (pending) {
      return pending;
    }

    const loadPromise = source
      .load()
      .then(async (template) => {
        if (!template) {
          return null;
        }

        const model = clonePreviewModel(template);
        await this.compilePipelines(model, this.scene);
        if (this.isDisposed) {
          disposePreviewModel(model);
          return null;
        }
        this.models.set(source.cacheKey, model);
        return model;
      })
      .catch((error) => {
        console.error(`[BuildingPreview] Failed to load ${source.cacheKey}`, error);
        return null;
      })
      .finally(() => this.modelPromises.delete(source.cacheKey));
    this.modelPromises.set(source.cacheKey, loadPromise);
    return loadPromise;
  }
}

function standOnPlace(model: THREE.Group, { position, turnY }: GhostPlace): void {
  model.position.copy(position);
  model.rotation.set(0, BUILDING_TEMPLATE_YAW + turnY, 0);
  holdPartHeadings(model);
  model.updateMatrixWorld();
}

function clonePreviewModel(template: THREE.Group): THREE.Group {
  const model = template.clone(true);
  model.position.set(0, -100, 0);
  holdPartHeadings(model);
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }

    child.material = Array.isArray(child.material)
      ? child.material.map((material) => clonePreviewMaterial(material))
      : clonePreviewMaterial(child.material);
  });
  return model;
}

function clonePreviewMaterial(material: THREE.Material): THREE.Material {
  const clone = material.clone();
  if (clone instanceof THREE.MeshStandardMaterial || clone instanceof THREE.MeshBasicMaterial) {
    clone.color.set(PREVIEW_BUILD_COLOR_VALID);
    clone.opacity = 0.75;
    clone.transparent = true;
  }
  return clone;
}

/**
 * Dim a placed-but-unconfirmed building in place: the instance keeps its
 * silhouette but reads as disabled until the placement tx echoes back.
 * Materials are cloned per instance — dispose them via
 * disposeClonedBuildingMaterials when the instance leaves the scene.
 */
export function applyPendingBuildingMaterials(model: THREE.Group): void {
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }

    child.material = Array.isArray(child.material)
      ? child.material.map((material) => clonePendingMaterial(material))
      : clonePendingMaterial(child.material);
  });
}

export function disposeClonedBuildingMaterials(model: THREE.Group): void {
  disposePreviewModel(model);
}

function clonePendingMaterial(material: THREE.Material): THREE.Material {
  const clone = material.clone();
  if (clone instanceof THREE.MeshStandardMaterial || clone instanceof THREE.MeshBasicMaterial) {
    clone.color.multiplyScalar(0.7);
    clone.opacity = 0.55;
    clone.transparent = true;
  }
  return clone;
}

function disposePreviewModel(model: THREE.Group): void {
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      forEachMaterial(child.material, (material) => material.dispose());
    }
  });
}

function forEachMaterial(
  material: THREE.Material | THREE.Material[],
  callback: (material: THREE.Material) => void,
): void {
  (Array.isArray(material) ? material : [material]).forEach(callback);
}
