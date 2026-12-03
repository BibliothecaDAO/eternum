import { GAME_ENVIRONMENTS, generatedConfigName } from "../../shared/game-environments";
import type { DeploymentEnvironment } from "./types";

export function resolveDeploymentEnvironment(value: string): DeploymentEnvironment {
  const environment = GAME_ENVIRONMENTS.find((candidate) => candidate.id === value);
  if (!environment) {
    throw new Error(
      `Unsupported environment "${value}". Expected one of: ${GAME_ENVIRONMENTS.map(({ id }) => id).join(", ")}`,
    );
  }
  return { ...environment, configPath: `config/generated/${generatedConfigName(environment.gameType)}` };
}
