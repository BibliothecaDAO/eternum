import { Effect } from "effect";
import type { RelayPorts, Withdrawal } from "../ports";
import { runRelay } from "../relay";
import { DurableRelayStore } from "../state";
import { memoryStorage } from "./memory-storage";

const claim = (transactionHash: string): Withdrawal => ({
  chainId: "0x1",
  seasonId: 1,
  transactionHash,
  realmsId: "0x2",
  amount: "17",
  prizeRank: 0,
  prizeCount: 0,
  confirmedAt: 1,
});
export function relayPaying(names: string[]) {
  const store = new DurableRelayStore(memoryStorage().storage);
  const refusals = new Map<string, string>();
  const reported = new Set<string>();
  const ports = {
    identity: { linkedWallet: () => Effect.succeed("0x123") },
    shard: {
      confirmedHead: () => Effect.succeed(0),
      blockHash: () => Effect.succeed("0xa"),
      eventsPage: () =>
        Effect.succeed({
          chainId: "0x1",
          number: 0,
          hash: "0xa",
          parentHash: "0x0",
          status: "ACCEPTED_ON_L2",
          withdrawals: names.map(claim),
        }),
      withdrawal: () => Effect.succeed(null),
    },
    ledger: {
      payment: (row: Withdrawal) =>
        Effect.succeed(reported.has(row.transactionHash) ? { ...row, paid: false, wallet: "0x0" } : null),
      voided: () => Effect.succeed(false),
      reportMany: (rows: Withdrawal[]) => {
        rows.forEach((row) => reported.add(row.transactionHash));
        return Effect.succeed(rows.map((row) => ({ claimId: row.transactionHash, error: null })));
      },
      payMany: (rows: { withdrawal: Withdrawal }[]) =>
        Effect.succeed(
          rows.map(({ withdrawal: { transactionHash } }) => ({
            claimId: transactionHash,
            error: refusals.get(transactionHash) ?? null,
          })),
        ),
    },
  } as unknown as RelayPorts;
  return { store, refusals, tick: () => Effect.runPromise(runRelay("0x1", ports, store)) };
}
