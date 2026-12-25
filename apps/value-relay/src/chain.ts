import { UNLOCK_EXCEEDED } from "./payout-answers";
import type { Cosignature } from "@realms-world/value-ledger";
import { RecordedSigner } from "./recorded-signer";
import type { LedgerPayDecision } from "@realms-world/identity";
import {
  rpcAt,
  readConfirmedLedgerHead,
  readFinalLedgerHead,
  decodeFrontierSeason,
  decodeWithdrawalPayment,
} from "@realms-world/value-ledger";
import { Account } from "starknet";
import type { RelayPorts, Withdrawal, RelayEffect } from "./ports";
import { frontierPayment } from "./adapters";
import { Effect } from "effect";
import { RelayFailure, relayOperation } from "./ports";

interface LedgerCredentials {
  rpcUrl: string;
  contractAddress: string;
  accountAddress: string;
  privateKey: string;
}

export const ledgerPaymentRead =
  (rpcUrl: string, address: string, head: number | "latest" = "latest"): RelayPorts["ledger"]["payment"] =>
  (withdrawal) =>
    relayOperation("read withdrawal report", async () => {
      const fields = await rpcAt(rpcUrl).callContract(
        {
          contractAddress: address,
          entrypoint: "get_payment",
          calldata: [withdrawal.chainId, withdrawal.transactionHash],
        },
        head,
      );
      return decodeWithdrawalPayment(fields);
    });

/** A payment the head shows is not settled until the accepted block shows it too; this asks both. */
export const ledgerPaymentProof =
  (rpcUrl: string, address: string): RelayPorts["ledger"]["paymentProof"] =>
  (withdrawal) =>
    relayOperation("read withdrawal proof", async () => {
      const provider = rpcAt(rpcUrl);
      const atHead = (await Effect.runPromise(ledgerPaymentRead(rpcUrl, address)(withdrawal)))?.paid === true;
      // The head's answer is enough to resume work known to be undone; only settlement needs the accepted block, so a
      // failed lookup of it leaves the claim awaiting proof, never blocks its recovery.
      const final = await readFinalLedgerHead(provider).catch(() => null);
      const accepted = final
        ? await Effect.runPromise(ledgerPaymentRead(rpcUrl, address, final.number)(withdrawal)).catch(() => null)
        : null;
      return { atHead, final: final && accepted?.paid ? { block: final.number, hash: final.hash } : null };
    });

/** Recovery only reads payment state after a confirmed pause has stopped further transfers. */
export async function ledgerResetPayments(rpcUrl: string, address: string): Promise<RelayPorts["ledger"]["payment"]> {
  const provider = rpcAt(rpcUrl);
  const head = await readConfirmedLedgerHead(provider);
  const paused = await provider.callContract(
    { contractAddress: address, entrypoint: "is_paused", calldata: [] },
    head.number,
  );
  if (paused.length !== 1 || BigInt(paused[0]!) !== 1n) throw new Error("reset_requires_paused_ledger");
  return ledgerPaymentRead(rpcUrl, address, head.number);
}

/** Closing voids unpaid debt even when identity has no wallet; recover from the confirmed view, not event delivery. */
export const ledgerWithdrawalVoided =
  (rpcUrl: string, address: string): RelayPorts["ledger"]["voided"] =>
  (withdrawal) =>
    relayOperation("read withdrawal void", async () => {
      const provider = rpcAt(rpcUrl);
      const head = await readConfirmedLedgerHead(provider);
      const payment = await Effect.runPromise(ledgerPaymentRead(rpcUrl, address, head.number)(withdrawal));
      if (payment?.paid) return false;
      if (payment && payment.seasonId !== withdrawal.seasonId) throw new Error("ledger_report_mismatch");
      const fields = await provider.callContract(
        {
          contractAddress: address,
          entrypoint: "get_frontier",
          calldata: [withdrawal.chainId, String(withdrawal.seasonId)],
        },
        head.number,
      );
      return decodeFrontierSeason(fields).closed;
    });

/** Reporting is a separate confirmed transaction; a failed later payment cannot erase the custody guard. */
export const ledgerReportAdapter =
  (credentials: LedgerCredentials): ((withdrawal: Withdrawal) => RelayEffect<void>) =>
  (withdrawal) =>
    relayOperation("report Frontier withdrawal", async () => {
      const previous = await Effect.runPromise(
        ledgerPaymentRead(credentials.rpcUrl, credentials.contractAddress)(withdrawal),
      );
      if (previous?.paid) return;
      if (previous) {
        if (
          previous.seasonId !== withdrawal.seasonId ||
          BigInt(previous.amount) !== BigInt(withdrawal.amount) ||
          previous.prizeRank !== withdrawal.prizeRank ||
          previous.prizeCount !== withdrawal.prizeCount
        )
          throw new RelayFailure({ operation: "ledger_report_mismatch" });
        return;
      }
      const amount = BigInt(withdrawal.amount);
      const { provider, account } = ledgerAccountOf(credentials);
      try {
        const transaction = await account.execute({
          contractAddress: credentials.contractAddress,
          entrypoint: "report_withdrawal",
          calldata: [
            withdrawal.chainId,
            String(withdrawal.seasonId),
            withdrawal.transactionHash,
            String(amount & (2n ** 128n - 1n)),
            String(amount >> 128n),
            String(withdrawal.prizeRank),
            String(withdrawal.prizeCount),
          ],
        });
        const receipt = await provider.waitForTransaction(transaction.transaction_hash, { errorStates: [] });
        if (receipt.isReverted()) throw paymentFailure(receipt.revert_reason);
      } catch (error) {
        if (error instanceof RelayFailure) throw error;
        throw paymentFailure(error instanceof Error ? error.message : "");
      }
      const reported = await Effect.runPromise(
        ledgerPaymentRead(credentials.rpcUrl, credentials.contractAddress)(withdrawal),
      );
      if (
        !reported ||
        reported.seasonId !== withdrawal.seasonId ||
        BigInt(reported.amount) !== amount ||
        reported.prizeRank !== withdrawal.prizeRank ||
        reported.prizeCount !== withdrawal.prizeCount
      )
        throw new Error("withdrawal_report_not_recorded");
    });

/** Identity journals each signed pay decision; eligibility is never reconstructed from an inclusion clock. */
export const ledgerClaimAdapter =
  (
    credentials: LedgerCredentials,
    record: (decision: LedgerPayDecision) => Promise<void>,
  ): ((withdrawal: Withdrawal, wallet: string, signature: Cosignature) => RelayEffect<void>) =>
  (withdrawal, wallet, signature) =>
    frontierPayment(async (entrypoint, calldata) => {
      const provider = rpcAt(credentials.rpcUrl);
      const signer = new RecordedSigner(credentials.privateKey, (transactionHash) =>
        record({
          chainId: withdrawal.chainId,
          claimId: withdrawal.transactionHash,
          transactionHash,
          realmsId: withdrawal.realmsId,
          wallet,
          seasonId: withdrawal.seasonId,
          amount: withdrawal.amount,
        }),
      );
      const account = new Account({ provider, address: credentials.accountAddress, signer });
      try {
        const transaction = await account.execute({
          contractAddress: credentials.contractAddress,
          entrypoint,
          calldata: [...calldata],
        });
        const receipt = await provider.waitForTransaction(transaction.transaction_hash, { errorStates: [] });
        if (receipt.isReverted()) throw paymentFailure(receipt.revert_reason);
      } catch (error) {
        if (error instanceof RelayFailure) throw error;
        throw paymentFailure(error instanceof Error ? error.message : "");
      }
    })(withdrawal, wallet, signature);

/** Pausing is idempotent at the port, including a retry after the pause transaction landed. */
export const ledgerPauserAdapter = (credentials: LedgerCredentials): (() => import("./ports").RelayEffect<void>) => {
  return () =>
    relayOperation("pause ledger payouts", async () => {
      const { provider, account } = ledgerAccountOf(credentials);
      const paused = await provider.callContract(
        { contractAddress: credentials.contractAddress, entrypoint: "is_paused", calldata: [] },
        "latest",
      );
      if (paused.length !== 1) throw new Error("invalid_pause_state");
      if (BigInt(paused[0]!) === 1n) return;
      if (BigInt(paused[0]!) !== 0n) throw new Error("invalid_pause_state");
      const transaction = await account.execute({
        contractAddress: credentials.contractAddress,
        entrypoint: "pause",
        calldata: [],
      });
      const receipt = await provider.waitForTransaction(transaction.transaction_hash);
      if (receipt.isReverted()) throw new Error("ledger_pause_reverted");
    });
};

const ledgerAccountOf = (credentials: LedgerCredentials) => {
  const provider = rpcAt(credentials.rpcUrl);
  const account = new Account({ provider, address: credentials.accountAddress, signer: credentials.privateKey });
  return { provider, account };
};

/** Only ruled terminal failures leave the retry queue; a day-boundary unlock refusal stays retryable. */
export const paymentFailure = (reason = "") => {
  const operation = reason.includes("Ledger: invalid cosignature")
    ? "ledger_invalid_cosignature"
    : reason.includes("Ledger: claim already paid")
      ? "ledger_claim_already_paid"
      : reason.includes("Ledger: claim window ended")
        ? "ledger_claim_window_ended"
        : reason.includes("Ledger: season closed")
          ? "ledger_season_closed"
          : reason.includes("Ledger: conflicting withdrawal report")
            ? "ledger_report_mismatch"
            : reason.includes("Ledger: invalid withdrawal")
              ? "ledger_invalid_withdrawal"
              : reason.includes("Ledger: unlock exceeded")
                ? UNLOCK_EXCEEDED
                : "pay Frontier claim";
  return new RelayFailure({ operation });
};
