import type { ConfigurationNetwork } from "../../shared/game-environments";

type DeploymentChain = ConfigurationNetwork;
type DeploymentGameType = import("../../source/common/types").GameType;
export type DeploymentEnvironmentId = import("../../shared/game-environments").GameEnvironmentId;
type ExecutionMode = "batched" | "sequential";

export interface DeploymentEnvironment {
  id: DeploymentEnvironmentId;
  chain: DeploymentChain;
  gameType: DeploymentGameType;
  configPath: string;
  accountAddress?: string;
  privateKey?: string;
}

interface ExecutedConfigStep {
  id: string;
  description: string;
  transactionHash?: string;
}

export interface LaunchGameSummary {
  finalizeAt?: number;
  /** Transactions the Blitz roster settlement took at game start. */
  settlementTransactions?: number;
  environment: DeploymentEnvironmentId;
  chain: DeploymentChain;
  gameType: DeploymentGameType;
  gameName: string;
  startTime: number;
  startTimeIso: string;
  durationSeconds?: number;
  rpcUrl: string;
  gameId?: number;
  worldAddress?: string;
  createGameTxHash?: string;
  configMode: ExecutionMode;
  configSteps: ExecutedConfigStep[];
  dryRun: boolean;
  outputPath?: string;
}
