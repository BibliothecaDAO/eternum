import { timingSafeEqual } from "node:crypto";
import { constants, hash } from "starknet";
import { operatorRelease as release } from "../../../packages/identity/src/game-release";
import { definedFrame, felt, type PlayInvoke } from "../vrf/transaction";
import type { PlayerAccountCheck } from "./account-rpc-policy";

const DEPLOY = hash.starknetKeccak(constants.LegacyUDC.ENTRYPOINT);
const ADD = hash.starknetKeccak("add_device");
const READS = new Set([
  "starknet_specVersion",
  "starknet_chainId",
  "starknet_blockNumber",
  "starknet_call",
  "starknet_getNonce",
  "starknet_getClassHashAt",
  "starknet_getStorageAt",
  "starknet_getTransactionStatus",
  "starknet_getTransactionReceipt",
]);

export function operatorAuth(chainId: string, token?: string, address?: string) {
  if (!token) return () => undefined;
  const sender = felt(address);
  if (!sender || felt(chainId) !== felt(release.chainId) || /\s/.test(token)) throw new Error("Invalid game operator");
  const expected = Buffer.from(`Bearer ${token}`);
  return (request: Request) => {
    const actual = Buffer.from(request.headers.get("authorization") ?? "");
    return actual.length === expected.length && timingSafeEqual(actual, expected) ? sender : undefined;
  };
}

function operatorInvoke(method: string, params: unknown): PlayInvoke | undefined {
  if (!params || typeof params !== "object") return;
  const named = params as Record<string, unknown>;
  if (method === "starknet_addInvokeTransaction" && Object.keys(params).length === 1)
    return (Array.isArray(params) ? params[0] : named.invoke_transaction) as PlayInvoke;
  if (method !== "starknet_estimateFee" || Object.keys(params).length !== 3) return;
  const [transactions, flags, block] = Array.isArray(params)
    ? params
    : [named.request, named.simulation_flags, named.block_id];
  if (block !== "latest" || !Array.isArray(flags) || flags.length !== 1 || flags[0] !== "SKIP_VALIDATE") return;
  if (Array.isArray(transactions) && transactions.length === 1) return transactions[0];
}

function matchesSubmitter(tx: PlayInvoke, sender: bigint, query: boolean) {
  return (
    tx.type === "INVOKE" &&
    definedFrame(tx) &&
    felt(tx.sender_address) === sender &&
    felt(tx.version) === (query ? (1n << 128n) + 3n : 3n) &&
    felt(tx.nonce) !== undefined &&
    felt(tx.tip) === 0n &&
    tx.nonce_data_availability_mode === "L1" &&
    tx.fee_data_availability_mode === "L1" &&
    [tx.paymaster_data, tx.account_deployment_data, tx.proof_facts ?? []].every(
      (data) => Array.isArray(data) && data.length === 0,
    ) &&
    Array.isArray(tx.signature) &&
    tx.signature.length === (query ? 0 : 2) &&
    tx.signature.every(felt)
  );
}

export async function permitsOperatorRequest(
  { method, params }: { method: string; params?: unknown },
  sender: bigint,
  isRegistryAccount: PlayerAccountCheck,
): Promise<boolean> {
  if (READS.has(method)) return true;
  const tx = operatorInvoke(method, params);
  const query = method === "starknet_estimateFee";
  if (!tx || !matchesSubmitter(tx, sender, query)) return false;
  if (!Array.isArray(tx.calldata) || tx.calldata.some((value) => felt(value) === undefined)) return false;
  const [count, target, selector, length, ...args] = tx.calldata.map(felt);
  if (count !== 1n || !target || length !== BigInt(args.length)) return false;
  if (selector === ADD && args.length === 3 && args.every(Boolean)) return isRegistryAccount(tx.calldata[1]!);
  const [accountClass, salt, unique, size, owner, registry] = args;
  return (
    selector === DEPLOY &&
    target === felt(constants.LegacyUDC.ADDRESS) &&
    args.length === 6 &&
    accountClass === felt(release.accountClass) &&
    !!owner &&
    salt === owner &&
    unique === 0n &&
    size === 2n &&
    registry === felt(release.registryAddress)
  );
}
