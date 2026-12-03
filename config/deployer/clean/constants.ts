import { resolveDeploymentEnvironment } from "./environment";
import type { DeploymentEnvironmentId } from "./types";
import { nativePresetIdFor } from "../../source/native";

export const BLITZ_REGISTRATION_COUNT_CAP = 96;
export function presetIdForEnvironment(environment: DeploymentEnvironmentId): number {
  return nativePresetIdFor(resolveDeploymentEnvironment(environment).gameType);
}
