import type { NativeFactStore } from "../client/native-fact-store";

export const gameReleaseReached = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  release: number,
): boolean | undefined => {
  const pin = store.get("GameRelease", { game_id: gameId });
  return pin === undefined ? undefined : pin.release_id >= release;
};
