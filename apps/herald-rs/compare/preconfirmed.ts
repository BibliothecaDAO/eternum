import { readFileSync } from "node:fs";
import type { Notification, PreconfirmedBlock } from "./fake-madara";

interface Entry {
  at: number;
  kind: string;
  value: { id?: number; method?: string; params?: { result?: { block_number?: number } } } & Record<string, unknown>;
}

export type ReplayStep = { head: number; preconfirmed?: PreconfirmedBlock } | { notification: Notification };

export interface PreconfirmedRecording {
  initial?: PreconfirmedBlock;
  steps: ReplayStep[];
  firstHead: number;
  lastHead: number;
  notifications: number;
  failedReads: number;
  senders: string[];
}

function busiest(senders: (string | undefined)[]): string[] {
  const sent = new Map<string, number>();
  for (const sender of senders)
    if (sender) sent.set(`0x${BigInt(sender).toString(16)}`, (sent.get(`0x${BigInt(sender).toString(16)}`) ?? 0) + 1);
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
  for (const { kind, value } of entries) {
    if (kind === "read_failed") failedReads++;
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
    steps.push({ notification: { method: value.method, params: { result: value.params!.result } } });
  }
  const heads = steps.flatMap((step) => ("head" in step ? [step.head] : []));
  if (heads.length === 0) throw new Error(`${path} records no head`);
  const senders = busiest(
    steps.flatMap((step) => {
      if (!("notification" in step) || step.notification.method === "starknet_subscriptionNewTransactionReceipts")
        return [];
      const result = step.notification.params.result as {
        sender_address?: string;
        transaction?: { sender_address?: string };
      };
      return [result.transaction?.sender_address ?? result.sender_address];
    }),
  );
  return { initial, steps, firstHead: heads[0]!, lastHead: heads.at(-1)!, notifications, failedReads, senders };
}
