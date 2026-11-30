import { BUILDINGS_GROUPS, PREVIEW_BUILD_COLOR_VALID } from "@/three/constants";
import { HoverSound } from "@/three/sound/hover-sound";
import { ResourceIdToMiningType } from "@bibliothecadao/eternum";
import { BuildingType, ResourceMiningTypes, ResourcesIds } from "@bibliothecadao/types";
import * as THREE from "three";
import type { PipelineCompiler } from "../pipeline-compiler";
import { BUILDING_TEMPLATE_YAW } from "../scenes/hexception-models";
import { holdPartHeadings } from "../structures/held-heading";

interface BuildingPreviewSource {
  cacheKey: string;
  load(): Promise<THREE.Group | null>;
}

type ResolveBuildingPreviewSource = (
  group: BUILDINGS_GROUPS,
  building: BuildingType | ResourceMiningTypes,
) => BuildingPreviewSource | null;

export class BuildingPreview {
  private previewBuilding: { type: BuildingType; resource?: ResourcesIds } | null = null;
  private readonly modelPromises = new Map<string, Promise<THREE.Group | null>>();
  private readonly models = new Map<string, THREE.Group>();
  private currentHexHovered: THREE.Vector3 | null = null;
  private currentTurnY = 0;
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

    return {
      buildingGroup: building.resource ? BUILDINGS_GROUPS.RESOURCES_MINING : BUILDINGS_GROUPS.BUILDINGS,
      buildingType: building.resource ? (ResourceIdToMiningType[building.resource] ?? null) : building.type,
    };
  }

  public setPreviewBuilding(building: { type: BuildingType; resource?: ResourcesIds }): void {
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
      if (!model || !buildingSelectionsMatch(this.previewBuilding, building)) {
        return;
      }
      // A ghost that loads after its plot was set stands there at once, not where it last stood.
      if (this.currentHexHovered) this.standOnPlot(model);
      this.scene.add(model);
    });
  }

  public getPreviewBuilding(): { type: BuildingType; resource?: ResourcesIds } | null {
    return this.previewBuilding;
  }

  public clearPreviewBuilding(): void {
    const { buildingGroup, buildingType } = this.getBuildingType();
    const model = this.getBuildingModel(buildingGroup, buildingType);
    model?.parent?.remove(model);
    this.previewBuilding = null;
  }

  public setBuildingPosition(position: THREE.Vector3, turnY: number): void {
    if (!this.previewBuilding) {
      return;
    }

    if (!this.currentHexHovered) {
      this.currentHexHovered = position.clone();
      this.hoverSound.play();
    } else if (!this.currentHexHovered.equals(position)) {
      this.hoverSound.play();
      this.currentHexHovered.copy(position);
    }

    this.currentTurnY = turnY;
    const { buildingGroup, buildingType } = this.getBuildingType();
    const model = this.getBuildingModel(buildingGroup, buildingType);
    if (model) this.standOnPlot(model);
  }

  private standOnPlot(model: THREE.Group): void {
    model.position.copy(this.currentHexHovered!);
    model.rotation.set(0, BUILDING_TEMPLATE_YAW + this.currentTurnY, 0);
    holdPartHeadings(model);
    model.updateMatrixWorld();
  }

  public setBuildingColor(color: THREE.Color): void {
    const { buildingGroup, buildingType } = this.getBuildingType();
    this.getBuildingModel(buildingGroup, buildingType)?.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        forEachMaterial(child.material, (material) => {
          if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) {
            material.color.copy(color);
          }
        });
      }
    });
  }

  public resetBuildingColor(): void {
    this.setBuildingColor(new THREE.Color(PREVIEW_BUILD_COLOR_VALID));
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
    this.currentHexHovered = null;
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

function buildingSelectionsMatch(
  current: { type: BuildingType; resource?: ResourcesIds } | null,
  expected: { type: BuildingType; resource?: ResourcesIds },
): boolean {
  return current?.type === expected.type && current.resource === expected.resource;
}
