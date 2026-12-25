import type { ID } from "@bibliothecadao/types";
import { create } from "zustand";

export const useFallenStore = create<{ fallen: readonly string[] }>(() => ({ fallen: [] }));

export const hasFallen = (fighter: ID): boolean => useFallenStore.getState().fallen.includes(`${fighter}`);

export const tellFallen = (fighter: ID): void => {
  if (!hasFallen(fighter)) useFallenStore.setState(({ fallen }) => ({ fallen: [...fallen, `${fighter}`] }));
};

export const letFallenGo = (fighter: ID): boolean => {
  const lay = hasFallen(fighter);
  if (lay) useFallenStore.setState(({ fallen }) => ({ fallen: fallen.filter((each) => each !== `${fighter}`) }));
  return lay;
};

export const letAllFallenGo = (): void => useFallenStore.setState({ fallen: [] });
