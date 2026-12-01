import { create } from "zustand";

type Playback = "sent" | "playing";

const useFightPlaybackStore = create<{ fights: ReadonlyMap<number, Playback> }>(() => ({ fights: new Map() }));

const setFight = (armyId: number, playback: Playback | null): void =>
  useFightPlaybackStore.setState(({ fights }) => {
    const next = new Map(fights);
    if (playback === null) next.delete(armyId);
    else next.set(armyId, playback);
    return { fights: next };
  });

const fightOf = (armyId: number): Playback | undefined => useFightPlaybackStore.getState().fights.get(armyId);

export const holdFightResults = (armyId: number): void => setFight(armyId, "sent");

export const fightPlays = (armyId: number, played: Promise<void>): void => {
  if (fightOf(armyId) === undefined) return;
  setFight(armyId, "playing");
  void played.then(() => {
    if (fightOf(armyId) === "playing") setFight(armyId, null);
  });
};

export const fightConfirmed = (armyId: number): void => {
  if (fightOf(armyId) === "sent") setFight(armyId, null);
};

export const releaseFightResults = (armyId: number): void => setFight(armyId, null);

export const skipFightPlayback = (): void => useFightPlaybackStore.setState({ fights: new Map() });

export const useFightResultsHeld = (armyId?: number): boolean =>
  useFightPlaybackStore(({ fights }) => (armyId === undefined ? fights.size > 0 : fights.has(armyId)));
