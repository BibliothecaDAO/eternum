import { type SentCommand, sentTransactionHash, untilApplied, untilSettled } from "@/sync/action-outcome";
import { ACTION_ANSWER_WINDOW_MS, TransactionNoAnswerError } from "@bibliothecadao/eternum/game-client";
import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import type { BuildingType } from "@bibliothecadao/types";
import { useMemo } from "react";
import { create } from "zustand";

/** The order an army has in flight. */
export type OrderInFlight = "explore" | "move" | "attack" | "use";

/** An army's order in flight and, for one that takes it to a tile, that tile (a scene hex). */
type ArmyOrderInFlight = { order: OrderInFlight; to?: { col: number; row: number }; keepCardOnFailure?: boolean };

/**
 * What an action is sent for, and what the place that shows it needs to draw it while it is in flight. One action at
 * a time for each: an army's order, a plot's building, a realm's next army, a research row, a castle's level, an
 * army's refill, an army's tier, a transfer's shipment from one holding to another.
 */
interface InFlight {
  army: ArmyOrderInFlight;
  plot: { type: BuildingType; plot: { col: number; row: number } };
  deploy: number;
  research: true;
  quest: true;
  castle: true;
  refill: true;
  tier: true;
  shipment: true;
  seal: SealCall;
  relics: true;
  shopItem: ShopItemKind;
}
export type SealCall = "buy_seal" | "buy_gift_seal";
type Subject = keyof InFlight;
type Key = string | number;

/**
 * The acting surfaces' own state for the actions they sent: what is in flight, sent from this screen, its outcome not
 * known yet. Until that action's own outcome arrives (applied, refused with its reason, or unanswered) its control
 * cannot be pressed again, wherever the player looks for it. It is never a game fact.
 */
const useActionsInFlight = create<{
  flights: ReadonlyMap<string, unknown>;
  lastOutcome: { id: string; applied: boolean } | null;
}>(() => ({ flights: new Map(), lastOutcome: null }));

const idOf = (subject: Subject, key: Key): string => `${subject}:${key}`;

export const useInFlight = <S extends Subject>(subject: S, key: Key | null): InFlight[S] | undefined =>
  useActionsInFlight((state) =>
    key === null ? undefined : (state.flights.get(idOf(subject, key)) as InFlight[S] | undefined),
  );

export const inFlight = <S extends Subject>(subject: S, key: Key): InFlight[S] | undefined =>
  useActionsInFlight.getState().flights.get(idOf(subject, key)) as InFlight[S] | undefined;

/** Every action in flight for one kind of subject, by its key: a list reads each of its rows from it. */
export const useAllInFlight = <S extends Subject>(subject: S): ReadonlyMap<string, InFlight[S]> => {
  const flights = useActionsInFlight((state) => state.flights);
  return useMemo(() => {
    const prefix = `${subject}:`;
    const ofSubject = [...flights].filter(([id]) => id.startsWith(prefix));
    return new Map(ofSubject.map(([id, what]) => [id.slice(prefix.length), what as InFlight[S]]));
  }, [flights, subject]);
};

/** Hears each action as it goes in flight for one kind of subject, by its key, with what it is. */
export const onSent = <S extends Subject>(subject: S, heard: (key: string, what: InFlight[S]) => void): (() => void) =>
  useActionsInFlight.subscribe(({ flights }, { flights: before }) => {
    const prefix = `${subject}:`;
    for (const [id, what] of flights)
      if (id.startsWith(prefix) && !before.has(id)) heard(id.slice(prefix.length), what as InFlight[S]);
  });

/**
 * Hears each outcome for one kind of subject, by its key: the action is no longer in flight (applied, refused or
 * unanswered), and a surface that held its subject can offer it again.
 */
export const onOutcome = (subject: Subject, heard: (key: string, applied: boolean) => void): (() => void) =>
  useActionsInFlight.subscribe(({ flights, lastOutcome }, { flights: before }) => {
    const prefix = `${subject}:`;
    for (const id of before.keys())
      if (id.startsWith(prefix) && !flights.has(id))
        heard(id.slice(prefix.length), lastOutcome?.id === id ? lastOutcome.applied : false);
  });

export const sendOnce = async <S extends Subject>(
  subject: S,
  key: Key,
  what: InFlight[S],
  send: () => Promise<SentCommand>,
): Promise<string | null> => {
  const hold = take(idOf(subject, key), what);
  if (!hold) return null;
  let applied = false;
  try {
    const transactionHash = await appliedWithinAnswerWindow(send());
    applied = true;
    return transactionHash;
  } finally {
    free(hold, applied);
  }
};

const appliedWithinAnswerWindow = async (sent: Promise<SentCommand>): Promise<string> => {
  const transactionHash = sentTransactionHash(await sent);
  let expiry: ReturnType<typeof setTimeout> | undefined;
  const unanswered = new Promise<never>((_, reject) => {
    expiry = setTimeout(() => reject(new TransactionNoAnswerError(transactionHash)), ACTION_ANSWER_WINDOW_MS);
  });
  try {
    return await Promise.race([untilApplied(sent), unanswered]);
  } finally {
    clearTimeout(expiry);
  }
};

export const payOnce = <S extends Subject>(
  subject: S,
  key: Key,
  what: InFlight[S],
  send: () => Promise<SentCommand>,
): Promise<string | null> => holdOnce(subject, key, what, () => untilSettled(send()));

export const holdOnce = async <S extends Subject, T>(
  subject: S,
  key: Key,
  what: InFlight[S],
  act: () => Promise<T>,
): Promise<T | null> => {
  const hold = take(idOf(subject, key), what);
  if (!hold) return null;
  let applied = false;
  try {
    const result = await act();
    applied = true;
    return result;
  } finally {
    free(hold, applied);
  }
};

type Hold = { id: string };
const holders = new Map<string, Hold>();

const take = (id: string, what: unknown): Hold | null => {
  const { flights } = useActionsInFlight.getState();
  if (flights.has(id)) return null;
  const hold = { id };
  holders.set(id, hold);
  useActionsInFlight.setState({ flights: new Map(flights).set(id, what) });
  return hold;
};

const free = (hold: Hold, applied: boolean): void => {
  if (holders.get(hold.id) !== hold) return;
  holders.delete(hold.id);
  const flights = new Map(useActionsInFlight.getState().flights);
  flights.delete(hold.id);
  useActionsInFlight.setState({ flights, lastOutcome: { id: hold.id, applied } });
};
