import type { StaminaWaitStatus } from "@bibliothecadao/eternum/troop-stamina";
import { formatHeldAgainst, formatWait } from "@bibliothecadao/types";

import { PRICE_FACES, type PriceKind } from "./price-faces";
import { words } from "./words";

/**
 * Why a verb cannot run, standing where its button would: either what it needs against what there is (and the exact
 * wait when it fills by itself), or the one line naming what failed.
 */
export type Reason =
  | { kind: "short"; of: PriceKind; held: number | undefined; need: number; counted?: "limit"; wait?: Wait }
  | { kind: "failed"; line: string };

export type Wait = number | "never";

export type Stock = { held: number | undefined; perHour: number | undefined; limit: number | undefined };

const isOverLimit = ({ limit }: Stock, need: number): boolean => limit !== undefined && need > limit;

export const realmWait = (stock: Stock, need: number): Wait | undefined => {
  const { held, perHour } = stock;
  if (held === undefined || held >= need || isOverLimit(stock, need)) return undefined;
  return perHour !== undefined && perHour > 0 ? ((need - held) / perHour) * 3_600 : "never";
};

export const realmShortfall = (of: PriceKind, stock: Stock, need: number): Extract<Reason, { kind: "short" }> =>
  isOverLimit(stock, need)
    ? { kind: "short", of, counted: "limit", held: stock.limit, need }
    : { kind: "short", of, held: stock.held, need, wait: realmWait(stock, need) };

const waitLine = (wait: Wait): string => (wait === "never" ? words.noProduction : words.inTime(formatWait(wait)));

export const staminaWaitSeconds = (status: StaminaWaitStatus): number | undefined =>
  status.kind === "unreachable" ? undefined : status.waitSeconds;

export const shortfallLine = ({ of, held, need, counted, wait }: Extract<Reason, { kind: "short" }>): string => {
  const noun = PRICE_FACES[of].word;
  const pair = formatHeldAgainst(held, need);
  const line =
    counted === "limit"
      ? words.needsOverLimit(pair.need, noun, pair.held)
      : words.needsHave(pair.need, noun, pair.held);
  return wait === undefined ? line : `${line} · ${waitLine(wait)}`;
};

export const shortfallFace = ({ of, held, need, wait }: Extract<Reason, { kind: "short" }>) => ({
  icon: PRICE_FACES[of].icon,
  ...formatHeldAgainst(held, need),
  wait: wait === undefined ? undefined : waitLine(wait),
});

/** Any reason in its one line: what is short against what there is, or the line that names what failed. */
export const reasonLine = (reason: Reason): string => (reason.kind === "short" ? shortfallLine(reason) : reason.line);

/** An army short of stamina, as every surface says it: "Needs 50 stamina, have 13 · in 2m". */
export const staminaShortfall = (held: number | undefined, need: number, wait?: Wait): string =>
  shortfallLine({ kind: "short", of: "stamina", held, need, wait });
