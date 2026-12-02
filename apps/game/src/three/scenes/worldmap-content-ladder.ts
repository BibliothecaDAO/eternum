import { CameraView } from "./camera-view";

export interface WorldmapContentLadder {
  readonly band: CameraView;
  readonly structureModels: boolean;
  readonly armyModels: boolean;
  readonly clipTroops: boolean;
  readonly fx: boolean;
  readonly labels: boolean;
  readonly entityIcons: boolean;
}

const NEAR_LADDER: WorldmapContentLadder = Object.freeze({
  band: CameraView.Close,
  structureModels: true,
  armyModels: true,
  clipTroops: true,
  fx: true,
  labels: true,
  entityIcons: false,
});

const MID_LADDER: WorldmapContentLadder = Object.freeze({
  band: CameraView.Medium,
  structureModels: true,
  armyModels: true,
  clipTroops: true,
  fx: true,
  labels: true,
  entityIcons: false,
});

const FAR_LADDER: WorldmapContentLadder = Object.freeze({
  band: CameraView.Far,
  structureModels: false,
  armyModels: false,
  clipTroops: false,
  fx: false,
  labels: false,
  entityIcons: true,
});

export function resolveWorldmapContentLadder(view: CameraView): WorldmapContentLadder {
  switch (view) {
    case CameraView.Close:
      return NEAR_LADDER;
    case CameraView.Far:
      return FAR_LADDER;
    case CameraView.Medium:
    default:
      return MID_LADDER;
  }
}
