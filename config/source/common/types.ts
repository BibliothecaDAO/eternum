export type GameType = "blitz" | "frontier";

export interface BuildConfigOptions {
  gameType: GameType;
  durationMinutes?: number | null;
  durationSeconds?: number | null;
}
