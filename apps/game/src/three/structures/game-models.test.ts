import { Mesh, type Object3D } from "three";
import { expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { MODE_MODEL_PATHS } from "../constants/mode-model-paths";
import { createDeepGates } from "./deep-gate-kit";
import { createDeepAltarKit, createDeepArchiveKit, createDeepCoreKit, createDeepMineKit } from "./deep-site-kit";
import { createHyperstructureKit } from "./hyperstructure-kit";
import { NATURE_PATHS } from "./nature-kit";
import { isProceduralModelPath, resolveProceduralModel } from "./procedural-model-resolver";
import { REALM_PATHS } from "./realm-design";
import { realmCastleKitPath, realmWallKitPath } from "./realm-view-kit";
import { RUIN_KIT_PATHS } from "./ruin-kit";
import { spireModelPath } from "./spire-kit";
import { WELL_SHRINE_PATHS } from "./well-shrine-kit";

const ofEachMode = Object.values(MODE_MODEL_PATHS).flatMap(({ structureModelPaths, buildingModelPaths }) => [
  ...Object.values(structureModelPaths).flat(),
  ...Object.values(buildingModelPaths).flatMap((group) => Object.values(group)),
]) as string[];

const builtInCode = new Set(
  [
    ...ofEachMode,
    ...REALM_PATHS.flatMap((path) => [path, realmCastleKitPath(path), realmWallKitPath(path, 1)]),
    ...RUIN_KIT_PATHS,
    ...Object.values(NATURE_PATHS),
    ...Object.values(WELL_SHRINE_PATHS),
    ...(["surface", "veil", "hollow"] as const).map(spireModelPath),
  ].filter(isProceduralModelPath),
);

const models: [string, () => Object3D | undefined][] = [
  ...[...builtInCode].map((path): [string, () => Object3D | undefined] => [
    path,
    () => resolveProceduralModel(path)?.scene,
  ]),
  ...[...createDeepGates()].map(({ model }): [string, () => Object3D] => [model.name, () => model]),
  ["the Altar", () => createDeepAltarKit().scene],
  ["the Archive", () => createDeepArchiveKit().scene],
  ["the Core", () => createDeepCoreKit().scene],
  ["the Deep mine", () => createDeepMineKit().scene],
  ["the Hyperstructure", () => createHyperstructureKit().scene],
];

const isDrawn = (scene: Object3D | undefined): boolean => {
  let drawn = false;
  scene?.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const { array } = node.geometry.getAttribute("position");
    drawn ||= array.length > 0 && array.every(Number.isFinite);
  });
  return drawn;
};

it("builds every model the game makes in code, none of them empty", () => {
  expect(nonEmpty(models).flatMap(([name, build]) => (isDrawn(build()) ? [] : [name]))).toEqual([]);
});
