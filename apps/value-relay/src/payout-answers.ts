import { CosignerWait, permanentRefusalOf } from "./cosigner-client";
import type { HeldObligation } from "./ports";

export const RELAY_FRESH_SECONDS = 300;
export const WALLET_UNLINKED = "withdrawal_wallet_unlinked";
export const UNLOCK_EXCEEDED = "ledger_unlock_exceeded";
export const NO_PAYOUT_WALLET = "no_payout_wallet";
export const UNREADABLE_RECEIPT = "decode withdrawal receipt";
export const EVERY_WITHDRAWAL = "every withdrawal";
const WAITS_BY_THE_RULES: ReadonlySet<string> = new Set([
  WALLET_UNLINKED,
  UNLOCK_EXCEEDED,
  NO_PAYOUT_WALLET,
  CosignerWait.reason,
]);

export interface PayoutAnswer {
  payout: string;
  reason: string | null;
}
export interface WaitingPayout {
  payout: string;
  since: number;
  reason: string;
  needsPerson: boolean;
}

export const isOwedNow = ({ reason }: PayoutAnswer): boolean => reason !== null && !WAITS_BY_THE_RULES.has(reason);
export const needsPerson = (reason: string) => permanentRefusalOf(reason) !== null;

export const heldPayout = (held: HeldObligation) => ({
  payout:
    held.kind === "receipt"
      ? held.receipt.transactionHash
      : held.kind === "payment"
        ? held.withdrawal.transactionHash
        : held.row.transactionHash,
  reason: held.reason,
  needsPerson: held.kind !== "receipt" || held.reason === UNREADABLE_RECEIPT,
});
