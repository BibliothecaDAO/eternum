import { hash } from "starknet";
import { GAME_ENTRYPOINTS } from "../../../packages/value-ledger/src/shard-entrypoints";

const FIELD = (1n << 251n) + 17n * (1n << 192n) + 1n;
const ENTRIES = new Map(GAME_ENTRYPOINTS.map((entry) => [BigInt(hash.getSelectorFromName(entry.name)), entry]));
export const STAMP_TAG = "0x56524631";
export interface Bound {
  max_amount: string;
  max_price_per_unit: string;
}
export interface PlayInvoke {
  type: "INVOKE";
  version: string;
  sender_address: string;
  calldata: string[];
  signature: string[];
  nonce: string;
  tip: string;
  resource_bounds: { l1_gas: Bound; l2_gas: Bound; l1_data_gas: Bound };
  proof_facts?: string[];
  paymaster_data: string[];
  account_deployment_data: string[];
  nonce_data_availability_mode: "L1" | "L2";
  fee_data_availability_mode: "L1" | "L2";
}
export interface PlayIdentity {
  games: string;
  chainId: string;
  accountClassHash: string;
  l2GasBound: string;
  vrfPublicKey: { x: string; y: string };
}
export function felt(value: unknown): bigint | undefined {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value)) return undefined;
  const n = BigInt(value);
  return n < FIELD ? n : undefined;
}
const zero = (value: unknown) => felt(value) === 0n;
const canonical = (values: unknown): values is string[] =>
  Array.isArray(values) && values.every((value) => felt(value) !== undefined);
const TRANSACTION_FIELDS = new Set([
  "type",
  "version",
  "sender_address",
  "calldata",
  "signature",
  "nonce",
  "tip",
  "resource_bounds",
  "proof_facts",
  "paymaster_data",
  "account_deployment_data",
  "nonce_data_availability_mode",
  "fee_data_availability_mode",
]);
function onlyFields(value: unknown, fields: ReadonlySet<string>): boolean {
  return (
    !!value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((key) => fields.has(key))
  );
}
export function definedFrame(tx: PlayInvoke): boolean {
  return (
    onlyFields(tx, TRANSACTION_FIELDS) &&
    onlyFields(tx.resource_bounds, new Set(["l1_gas", "l2_gas", "l1_data_gas"])) &&
    Object.values(tx.resource_bounds).every((bound) => onlyFields(bound, new Set(["max_amount", "max_price_per_unit"])))
  );
}
function oneGameCall(call: unknown, games: string) {
  if (
    !canonical(call) ||
    call.length < 4 ||
    felt(call[0]) !== 1n ||
    felt(call[1]) !== felt(games) ||
    felt(call[3]) !== BigInt(call.length - 4)
  )
    return undefined;
  const entry = ENTRIES.get(felt(call[2])!);
  if (!entry) return undefined;
  if (
    entry.name === "play" &&
    (call.length < 8 ||
      call.length > 7 + 256 ||
      felt(call[4])! > 0xffffffffn ||
      felt(call[5])! > 0xffffffffn ||
      felt(call[6]) !== BigInt(call.length - 7))
  )
    return undefined;
  return entry;
}
function signedV3(tx: PlayInvoke): boolean {
  return (
    tx.type === "INVOKE" &&
    felt(tx.version) === 3n &&
    !!felt(tx.sender_address) &&
    felt(tx.nonce) !== undefined &&
    canonical(tx.signature) &&
    tx.signature.length > 0
  );
}
const GAS_KINDS = ["l1_gas", "l2_gas", "l1_data_gas"] as const;
const empty = (value: unknown) => Array.isArray(value) && value.length === 0;
const freeBounds = (bounds: unknown) =>
  !!bounds &&
  typeof bounds === "object" &&
  GAS_KINDS.every((kind) => zero((bounds as Partial<PlayInvoke["resource_bounds"]>)[kind]?.max_price_per_unit));

export function provableTransaction(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const tx = value as Partial<Record<keyof PlayInvoke, unknown>>;
  return (
    felt(tx.version) === 3n &&
    zero(tx.tip) &&
    freeBounds(tx.resource_bounds) &&
    empty(tx.paymaster_data) &&
    tx.nonce_data_availability_mode === "L1" &&
    tx.fee_data_availability_mode === "L1" &&
    [tx.account_deployment_data, tx.proof_facts].every((data) => data === undefined || empty(data))
  );
}
export function freeAtBound(value: unknown, l2GasBound: string): boolean {
  const limit = felt(l2GasBound);
  if (!limit || limit >= 1n << 64n || !provableTransaction(value)) return false;
  const bounds = (value as PlayInvoke).resource_bounds;
  return (
    felt(bounds.l2_gas.max_amount) === limit && zero(bounds.l1_gas.max_amount) && zero(bounds.l1_data_gas.max_amount)
  );
}
export interface GameInvocation {
  transaction: PlayInvoke;
  entrypoint: (typeof GAME_ENTRYPOINTS)[number];
}
export function gameInvoke(value: unknown, identity: PlayIdentity): GameInvocation | undefined {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const tx = value as PlayInvoke;
    if (!definedFrame(tx) || !signedV3(tx)) return undefined;
    const entrypoint = oneGameCall(tx.calldata, identity.games);
    if (!entrypoint || !freeAtBound(tx, identity.l2GasBound)) return undefined;
    if (entrypoint.stamp && tx.signature.length !== 3) return undefined;
    return { transaction: tx, entrypoint };
  } catch {
    return undefined;
  }
}
