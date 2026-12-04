import frontierMadaraConfig from "../generated/frontier.madara.json";

import type { GameType } from "../source/common/types";
export type { GameType };
import blitzMadaraConfig from "../generated/blitz.madara.json";

type NetworkConfigDocument = {
  configuration: any;
};

const configs: Record<GameType, NetworkConfigDocument> = {
  frontier: frontierMadaraConfig,
  blitz: blitzMadaraConfig,
};

export function getGeneratedConfig(gameType: GameType) {
  const configDocument = configs[gameType];
  if (!configDocument) throw new Error(`Invalid game type: ${gameType}. Must be "blitz" or "frontier".`);
  return configDocument.configuration as any;
}

export {
  GAME_ENVIRONMENTS,
  isGameEnvironmentId,
  type GameEnvironment,
  type GameEnvironmentId,
} from "../shared/game-environments";
