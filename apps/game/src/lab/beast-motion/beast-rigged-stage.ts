import { beastOfModel } from "@bibliothecadao/types";
import { Group, Vector3, type Camera, type Scene } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { BeastMotionAction } from "@/three/structures/beast-motion";
import { RiggedBeastEffects } from "@/three/structures/rigged-beast-effects";
import {
  RIGGED_BEAST_COUNT,
  RIGGED_BEAST_LIST,
  RiggedBeastActor,
  disposeRiggedTemplate,
  riggedBeastCatalogName,
  type RiggedBeastSpec,
} from "@/three/structures/rigged-beasts";
import { gltfLoader } from "@/three/utils/gltf-loader";
import type { FamilyBeastLabelAnchor } from "./beast-family-stage";

export { RIGGED_BEAST_COUNT };

const SPACING = 1.8;

interface MountedStageRiggedBeast {
  readonly spec: RiggedBeastSpec;
  readonly actor: RiggedBeastActor;
  readonly template: GLTF;
  readonly position: Vector3;
}

export class BeastRiggedStage {
  public readonly group = new Group();
  private readonly mounted: MountedStageRiggedBeast[] = [];
  private readonly effects: RiggedBeastEffects;
  private generation = 0;

  constructor(scene: Scene, camera: Camera) {
    this.effects = new RiggedBeastEffects(scene, camera);
  }

  public async load(sampleGroundY: (x: number, z: number) => number): Promise<void> {
    const token = ++this.generation;
    const gltfs = await Promise.all(RIGGED_BEAST_LIST.map((spec) => gltfLoader.loadAsync(spec.path)));
    if (token !== this.generation) {
      for (const gltf of gltfs) disposeRiggedTemplate(gltf.scene);
      return;
    }

    this.clear();
    const halfSpan = ((RIGGED_BEAST_LIST.length - 1) * SPACING) / 2;
    RIGGED_BEAST_LIST.forEach((spec, index) => {
      const template = gltfs[index];
      const x = index * SPACING - halfSpan;
      const groundY = sampleGroundY(x, 0);
      const position = new Vector3(x, groundY, 0);
      const actor = new RiggedBeastActor(template, spec.species, { castShadow: true });
      actor.setPlacement(position, 0, beastOfModel(spec.species).scale);
      this.group.add(actor.root);
      this.mounted.push({ spec, actor, template, position });
    });
    this.triggerAction("idle");
  }

  public triggerAction(action: BeastMotionAction): void {
    for (const entry of this.mounted) {
      entry.actor.playAction(action);
    }
  }

  public update(deltaSeconds: number): void {
    for (const entry of this.mounted) {
      entry.actor.update(deltaSeconds, this.effects, true);
    }
    this.effects.update(deltaSeconds);
  }

  public getLabelAnchors(): FamilyBeastLabelAnchor[] {
    return this.mounted.map((entry) => ({
      name: riggedBeastCatalogName(entry.spec.species),
      position: new Vector3(entry.position.x, entry.position.y + 1.75, entry.position.z),
    }));
  }

  public clear(): void {
    this.effects.clear();
    while (this.mounted.length > 0) {
      const entry = this.mounted.pop()!;
      entry.actor.dispose();
      disposeRiggedTemplate(entry.template.scene);
    }
  }

  public dispose(): void {
    this.generation++;
    this.clear();
    this.effects.dispose();
    this.group.removeFromParent();
  }
}
