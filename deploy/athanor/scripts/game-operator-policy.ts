import { timingSafeEqual } from "node:crypto";
import { constants, hash } from "starknet";
import { operatorRelease as release } from "../../../packages/identity/src/game-release";
import { definedFrame, felt, freeAtBound, type PlayInvoke } from "../vrf/transaction";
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

function matchesSubmitter(value: unknown, sender: bigint, gasBound: string): value is PlayInvoke {
  if (!freeAtBound(value, gasBound)) return false;
  const tx = value as PlayInvoke;
  return (
    tx.type === "INVOKE" &&
    definedFrame(tx) &&
    felt(tx.sender_address) === sender &&
    felt(tx.nonce) !== undefined &&
    Array.isArray(tx.signature) &&
    tx.signature.length === 2 &&
    tx.signature.every(felt)
  );
}

export async function permitsOperatorRequest(
  { method, params }: { method: string; params?: unknown },
  sender: bigint,
  gasBound: string,
  isRegistryAccount: PlayerAccountCheck,
): Promise<boolean> {
  if (READS.has(method)) return true;
  if (method !== "starknet_addInvokeTransaction" || !params || typeof params !== "object") return false;
  if (Object.keys(params).length !== 1) return false;
  const tx = Array.isArray(params) ? params[0] : (params as Record<string, unknown>).invoke_transaction;
  if (!matchesSubmitter(tx, sender, gasBound)) return false;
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
