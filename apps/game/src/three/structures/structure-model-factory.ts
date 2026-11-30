import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { RiftModelPath, isSettlementModelPath, settlementModelKind } from "../constants/scene-constants";
import InstancedModel from "../managers/instanced-model";
import { RewardTileModel } from "../rewards/reward-tile-model";
import { FrontierModel, frontierModelKind } from "./frontier-model";
import { isWonderModelPath } from "./realm-design";
import { SettlementModel } from "./settlement-model";

export type StructureModel = InstancedModel | RewardTileModel;

export function createStructureModel(gltf: GLTF, modelPath: string, capacity: number, name: string): StructureModel {
  const frontierKind = frontierModelKind(modelPath);
  if (frontierKind) return new FrontierModel(gltf, capacity, frontierKind);
  if (modelPath === RiftModelPath) return new RewardTileModel(gltf, capacity);
  if (isSettlementModelPath(modelPath))
    return new SettlementModel(gltf, capacity, settlementModelKind(modelPath), isWonderModelPath(modelPath));
  return new InstancedModel(gltf, capacity, false, name);
}
