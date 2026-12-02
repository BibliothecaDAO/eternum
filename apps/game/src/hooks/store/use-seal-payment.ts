import { create } from "zustand";

import { holdOnce, type SealCall, useInFlight } from "./use-actions-in-flight";

export interface SealPayment {
  readonly sending: SealCall | null;
  readonly refused: SealCall | null;
}

const useSealRefusals = create<Record<number, SealCall | undefined>>(() => ({}));

export const useSealPayment = (gameId: number | null): SealPayment => ({
  sending: useInFlight("seal", gameId) ?? null,
  refused: useSealRefusals((state) => (gameId === null ? undefined : state[gameId])) ?? null,
});

export const paySealOnce = async <T>(gameId: number, call: SealCall, pay: () => Promise<T>): Promise<T | null> => {
  const refused = (value: SealCall | undefined) => useSealRefusals.setState({ [gameId]: value });
  try {
    return await holdOnce("seal", gameId, call, () => {
      refused(undefined);
      return pay();
    });
  } catch (error) {
    refused(call);
    throw error;
  }
};
