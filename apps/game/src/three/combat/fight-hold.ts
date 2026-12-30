import type { ID } from "@bibliothecadao/types";
import { create } from "zustand";

const NO_FIGHT_CAME_AFTER_MS = 5_000;

export type Attack = readonly [attacker: ID, target: ID];

interface HeldFigures {
  fighter: string;
  attack: string;
  isOwn: boolean;
}

const nameOf = (attack: Attack): string => attack.join(" on ");

export const useFightHoldStore = create<{ presses: readonly HeldFigures[]; isVictoryTold: boolean }>(() => ({
  presses: [],
  isVictoryTold: false,
}));

const letGo = (press: HeldFigures): void => {
  if (useFightHoldStore.getState().presses.includes(press))
    useFightHoldStore.setState(({ presses }) => ({ presses: presses.filter((each) => each !== press) }));
};

const takenByFights = new WeakSet<HeldFigures>();

export const holdFightFigures = (attack: Attack) => {
  const held = attack.map((fighter) => ({ fighter: `${fighter}`, attack: nameOf(attack), isOwn: true }));
  useFightHoldStore.setState(({ presses }) => ({ presses: [...presses, ...held] }));
  const leaveToTheFight = () => held.filter((press) => !takenByFights.has(press)).forEach(letGo);
  return {
    letGo: () => held.forEach(letGo),
    chainSettled: () => void setTimeout(leaveToTheFight, NO_FIGHT_CAME_AFTER_MS),
  };
};

export const takeFightHold = (fighter: ID, attack: Attack, isOwn: boolean): (() => void) => {
  const taken =
    useFightHoldStore
      .getState()
      .presses.find(
        (each) => each.fighter === `${fighter}` && each.attack === nameOf(attack) && !takenByFights.has(each),
      ) ?? holdUnpressed({ fighter: `${fighter}`, attack: nameOf(attack), isOwn });
  takenByFights.add(taken);
  return () => letGo(taken);
};

const holdUnpressed = (held: HeldFigures): HeldFigures => {
  useFightHoldStore.setState(({ presses }) => ({ presses: [...presses, held] }));
  return held;
};

export const letGoOfAllFights = (): void => useFightHoldStore.setState({ presses: [] });

export const areFightFiguresHeld = (fighter: ID): boolean =>
  useFightHoldStore.getState().presses.some((press) => press.fighter === `${fighter}`);

export const onceFightIsShown = (fighters: readonly ID[], tell: () => void): void => {
  if (!fighters.some(areFightFiguresHeld)) return tell();
  const stop = useFightHoldStore.subscribe(() => {
    if (fighters.some(areFightFiguresHeld)) return;
    stop();
    tell();
  });
};
