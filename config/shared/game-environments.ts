/** Preset configuration profiles; shard identity is read separately from its manifest. */
type GameEnvironmentGameType = import("../source/common/types").GameType;

export const GAME_ENVIRONMENTS = [
  { id: "madara.blitz", gameType: "blitz" },
  { id: "madara.frontier", gameType: "frontier" },
] as const satisfies readonly { id: string; gameType: GameEnvironmentGameType }[];

export type GameEnvironment = (typeof GAME_ENVIRONMENTS)[number];
export type GameEnvironmentId = GameEnvironment["id"];

export const generatedConfigName = (gameType: GameEnvironmentGameType) => `${gameType}.madara.json`;

export const isGameEnvironmentId = (value: string): value is GameEnvironmentId =>
  GAME_ENVIRONMENTS.some((environment) => environment.id === value);
