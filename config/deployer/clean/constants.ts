import type { DeploymentEnvironment, DeploymentEnvironmentId } from "./types";
import { nativePresetIdFor } from "../../source/native";

export const BLITZ_REGISTRATION_COUNT_CAP = 96;
export function presetIdForEnvironment(environment: DeploymentEnvironmentId): number {
  return nativePresetIdFor(DEPLOYMENT_ENVIRONMENTS[environment].gameType);
}

export const DEPLOYMENT_ENVIRONMENTS: Record<DeploymentEnvironmentId, DeploymentEnvironment> = {
  "madara.blitz": {
    id: "madara.blitz",
    chain: "madara",
    gameType: "blitz",
    configPath: "config/generated/blitz.madara.json",
  },

  "madara.frontier": {
    id: "madara.frontier",
    chain: "madara",
    gameType: "frontier",
    configPath: "config/generated/frontier.madara.json",
  },
};
