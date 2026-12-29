// @vitest-environment node
import type { Node, NodeIO } from "@gltf-transform/core";
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh } from "three";
import { expect, it } from "vitest";
import { BUILDINGS_CENTER, BuildingType, getProducedResource } from "@bibliothecadao/types";
import { getGameModeConfig } from "@/config/game-modes";
import { MODE_MODEL_PATHS } from "../constants/mode-model-paths";
import { GAME_FAMILIES } from "../../../../../config/source/common/native-preset-modes";
import { createModelIO } from "../../../scripts/lib/model-io.mjs";
import { BUILDINGS_GROUPS } from "../constants/scene-constants";
import { FRONTIER_PAINTED_BUILDINGS } from "../structures/frontier-painted-buildings";
import { resolveProceduralModel } from "../structures/procedural-model-resolver";
import { prepareBuildingModel } from "./hexception-models";
import { resolveBuildingModelSelection } from "./hexception-building-model";

it("grounds each building and preserves its tap motion and mesh budget across Research tiers", async () => {
  const io = await createModelIO();
  const paths = new Set(FRONTIER_PAINTED_BUILDINGS.map(({ path }) => path));
  const kinds = Object.values(BuildingType).filter(
    (kind): kind is BuildingType => typeof kind === "number" && kind !== BuildingType.None,
  );
  for (const family of [GAME_FAMILIES.blitz, GAME_FAMILIES.frontier]) {
    const mode = getGameModeConfig(family);
    for (const [group, models] of Object.entries(MODE_MODEL_PATHS[mode.id].buildingModelPaths)) {
      if (group !== BUILDINGS_GROUPS.HYPERSTRUCTURE) Object.values(models).forEach((path) => paths.add(path));
    }
    const buildable = kinds.filter((kind) => mode.rules.isBuildingTypeAllowed(BuildingType[kind]));
    expect(buildable.length).toBeGreaterThan(0);
    for (const category of buildable) {
      for (let tier = 1; tier <= 3; tier++) {
        const selected = resolveBuildingModelSelection(
          {
            category,
            tier,
            col: BUILDINGS_CENTER[0] + 1,
            row: BUILDINGS_CENTER[1],
            resource: getProducedResource(category),
          },
          { stage: 0, wonder: false, frontier: mode.id === "frontier" },
        );
        const models: Readonly<Record<string, string>> = MODE_MODEL_PATHS[mode.id].buildingModelPaths[selected.group];
        const path = selected.tierPath ?? models[selected.type];
        expect(path, `${mode.id}: ${BuildingType[category]} tier ${tier}`).toBeTruthy();
        paths.add(path!);
      }
    }
  }
  for (const path of paths) {
    const procedural = resolveProceduralModel(path);
    const source = procedural ? procedural.scene : await readGlbScene(io, path);
    const model = prepareBuildingModel(source);
    model.position.set(3, 0.47, -2);
    model.rotation.y = 2.1;
    for (const scale of [0.01, 0.7, 1, 1.08]) {
      model.scale.setScalar(scale);
      expect(new Box3().setFromObject(model, true).min.y, path).toBeCloseTo(0.47, 6);
    }
    const tier = FRONTIER_PAINTED_BUILDINGS.find((entry) => entry.path === path);
    const motion = new Set<number>();
    let triangles = 0;
    let meshes = 0;
    model.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      meshes++;
      const tags = part.geometry.getAttribute("aMotion");
      if (tags) {
        for (let i = 0; i < tags.count; i++) motion.add(Math.floor(tags.getW(i)));
      }
      triangles += (part.geometry.index?.count ?? part.geometry.getAttribute("position").count) / 3;
      part.geometry.dispose();
    });
    if (tier) {
      const rotor = 1;
      const pennant = 3;
      const smoke = 4;
      expect(motion, path).toContain(tier.group === "farm" ? rotor : tier.group === "workshop" ? smoke : pennant);
      expect(meshes, path).toBe(2);
      expect(triangles, path).toBeGreaterThan(0);
      expect(triangles, path).toBeLessThanOrEqual(tier.architectureTriangles);
    }
  }
});

async function readGlbScene(io: NodeIO, path: string): Promise<Group> {
  const document = await io.read(new URL(`../../../public${path}`, import.meta.url).pathname);
  const source = new Group();
  for (const node of document.getRoot().listScenes()[0].listChildren()) source.add(sceneNode(node));
  return source;
}

/** Decode the file's actual vertex positions and complete node hierarchy; textures do not affect contact. */
function sceneNode(node: Node): Group {
  const group = new Group();
  new Matrix4().fromArray(node.getMatrix()).decompose(group.position, group.quaternion, group.scale);
  for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    group.add(
      new Mesh(
        new BufferGeometry().setAttribute(
          "position",
          new Float32BufferAttribute(primitive.getAttribute("POSITION")!.getArray()!, 3),
        ),
      ),
    );
  }
  for (const child of node.listChildren()) group.add(sceneNode(child));
  return group;
}
