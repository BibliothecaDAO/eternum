import { isVeLordsBurner } from "./value-plane";

export const TRANSFER_SELECTOR =
  "0x99cd8bde557814842a3121e8ddfd433a539b8c9f14bf31ebf108d12e6196e9";
const SETTLED = ["ACCEPTED_ON_L2", "ACCEPTED_ON_L1"];

export interface PaymentReceipt {
  execution_status?: string;
  finality_status?: string;
  events?: readonly PaymentEvent[];
}

export interface PaymentEvent {
  from_address: string;
  keys: readonly string[];
  data: readonly string[];
}

interface Transfer {
  from: bigint;
  to: bigint;
  wei: bigint;
}

export const isSettledPayment = (receipt: PaymentReceipt) =>
  receipt.execution_status === "SUCCEEDED" &&
  SETTLED.includes(receipt.finality_status ?? "");

export const isRevertedPayment = (receipt: PaymentReceipt) =>
  receipt.execution_status === "REVERTED";

const VELORDS_SPLIT_BPS = 500n;
const SPLIT_BPS_DENOMINATOR = 10_000n;

export interface LordsPayees {
  treasury: string;
  veLords: string;
}

const sharesWithVeLords = (payees: LordsPayees) =>
  BigInt(payees.veLords) !== BigInt(payees.treasury);

export const splitLordsPayment = (
  payees: LordsPayees,
  lordsWei: bigint,
): { treasuryWei: bigint; veLordsWei: bigint } => {
  if (lordsWei < 0n) throw new Error("LORDS amount must be non-negative");
  const veLordsWei = sharesWithVeLords(payees)
    ? (lordsWei * VELORDS_SPLIT_BPS) / SPLIT_BPS_DENOMINATOR
    : 0n;
  return { treasuryWei: lordsWei - veLordsWei, veLordsWei };
};

export interface LordsSplit {
  token: string;
  treasury: string;
  treasuryWei: bigint;
  veLords: string;
  veLordsWei: bigint;
}

export interface LordsCall {
  contractAddress: string;
  entrypoint: string;
  calldata: string[];
}

export const lordsSplitCalls = (split: LordsSplit): LordsCall[] => [
  ...(split.treasuryWei > 0n
    ? [lordsTransfer(split.token, split.treasury, split.treasuryWei)]
    : []),
  ...(split.veLordsWei > 0n ? veLordsCalls(split) : []),
];

const veLordsCalls = (split: LordsSplit): LordsCall[] => [
  lordsTransfer(split.token, split.veLords, split.veLordsWei),
  ...(isVeLordsBurner(split.veLords)
    ? [
        {
          contractAddress: split.veLords,
          entrypoint: "burn_lords",
          calldata: [],
        },
      ]
    : []),
];

const lordsTransfer = (
  token: string,
  recipient: string,
  amount: bigint,
): LordsCall => ({
  contractAddress: token,
  entrypoint: "transfer",
  calldata: [
    recipient,
    String(amount & ((1n << 128n) - 1n)),
    String(amount >> 128n),
  ],
});

export const tokenPaidBy = (
  receipt: PaymentReceipt,
  payment: {
    token: string;
    treasury: string;
    payers: readonly string[] | "anyone";
  },
): bigint => {
  const payers =
    payment.payers === "anyone" ? null : payment.payers.map(BigInt);
  return (receipt.events ?? [])
    .filter((event) => BigInt(event.from_address) === BigInt(payment.token))
    .map(transferOf)
    .filter(
      (transfer): transfer is Transfer =>
        transfer !== null &&
        transfer.to === BigInt(payment.treasury) &&
        (payers === null || payers.includes(transfer.from)),
    )
    .reduce((paid, transfer) => paid + transfer.wei, 0n);
};

export const lordsSplitPaidBy = (
  receipt: PaymentReceipt,
  payment: {
    token: string;
    treasury: string;
    veLords: string;
    payers: readonly string[];
  },
): { treasuryWei: bigint; veLordsWei: bigint; totalWei: bigint } => {
  const treasuryWei = tokenPaidBy(receipt, {
    token: payment.token,
    treasury: payment.treasury,
    payers: payment.payers,
  });
  const veLordsWei = sharesWithVeLords(payment)
    ? tokenPaidBy(receipt, {
        token: payment.token,
        treasury: payment.veLords,
        payers: payment.payers,
      })
    : 0n;
  return { treasuryWei, veLordsWei, totalWei: treasuryWei + veLordsWei };
};

export const transferOf = ({ keys, data }: PaymentEvent): Transfer | null => {
  if (keys.length === 0 || BigInt(keys[0]!) !== BigInt(TRANSFER_SELECTOR))
    return null;
  const [from, to, low, high] =
    keys.length === 3 ? [keys[1], keys[2], data[0], data[1]] : data;
  if (!from || !to || !low || !high) return null;
  return {
    from: BigInt(from),
    to: BigInt(to),
    wei: BigInt(low) + (BigInt(high) << 128n),
  };
};
