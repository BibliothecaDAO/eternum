import { readFileSync } from "node:fs";
import type { Notification, PreconfirmedBlock } from "./fake-madara";

interface Entry {
  at: number;
  kind: string;
  value: { id?: number; method?: string; params?: { result?: { block_number?: number } } } & Record<string, unknown>;
}

export type ReplayStep =
  | { head: number; preconfirmed?: PreconfirmedBlock }
  | { notification: Notification; at: number };

export interface PreconfirmedRecording {
  initial?: PreconfirmedBlock;
  steps: ReplayStep[];
  firstHead: number;
  lastHead: number;
  notifications: number;
  failedReads: number;
  senders: string[];
  senderOf: Map<string, string>;
}

export const felt = (value: string) => `0x${BigInt(value).toString(16)}`;

interface SubscribedTransaction {
  transaction_hash?: string;
  sender_address?: string;
  transaction?: { transaction_hash?: string; sender_address?: string };
}

function busiest(senders: (string | undefined)[]): string[] {
  const sent = new Map<string, number>();
  for (const sender of senders) if (sender) sent.set(felt(sender), (sent.get(felt(sender)) ?? 0) + 1);
  return [...sent].sort(([, left], [, right]) => right - left).map(([sender]) => sender);
}

export function readPreconfirmed(path: string): PreconfirmedRecording {
  const entries = readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Entry);
  const steps: ReplayStep[] = [];
  let initial: PreconfirmedBlock | undefined;
  let awaiting: { head: number; preconfirmed?: PreconfirmedBlock } | undefined;
  let notifications = 0;
  let failedReads = 0;
  for (const { at, kind, value } of entries) {
    if (kind === "read_failed" && value.kind === "preconfirmed_block") failedReads++;
    if (kind === "preconfirmed_block") {
      const block = value as unknown as PreconfirmedBlock;
      if (!awaiting && steps.length === 0) initial ??= block;
      if (awaiting && !awaiting.preconfirmed) awaiting.preconfirmed = block;
    }
    if (kind !== "ws" || value.id !== undefined || !value.method) continue;
    if (value.method === "starknet_subscriptionNewHeads") {
      awaiting = { head: value.params!.result!.block_number! };
      steps.push(awaiting);
      continue;
    }
    notifications++;
    steps.push({ notification: { method: value.method, params: { result: value.params!.result } }, at });
  }
  const heads = steps.flatMap((step) => ("head" in step ? [step.head] : []));
  if (heads.length === 0) throw new Error(`${path} records no head`);
  const transactions = steps.flatMap((step) =>
    "notification" in step && step.notification.method !== "starknet_subscriptionNewTransactionReceipts"
      ? [step.notification.params.result as SubscribedTransaction]
      : [],
  );
  const senders = busiest(transactions.map((result) => result.transaction?.sender_address ?? result.sender_address));
  const senderOf = new Map(
    transactions.flatMap((result) => {
      const hash = result.transaction_hash ?? result.transaction?.transaction_hash;
      const sender = result.transaction?.sender_address ?? result.sender_address;
      return hash && sender ? [[felt(hash), felt(sender)] as const] : [];
    }),
  );
  return {
    initial,
    steps,
    firstHead: heads[0]!,
    lastHead: heads.at(-1)!,
    notifications,
    failedReads,
    senders,
    senderOf,
  };
}
