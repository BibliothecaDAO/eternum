import { DeviceSigner } from "./device-signer";
export { DeviceSigner } from "./device-signer";
import { utils as starknetKeyUtils } from "@scure/starknet";
import {
  botRealmsId,
  isPermanentChain,
  playerAccountOn,
  type AccountChain,
  type DeviceChange,
} from "@realms-world/identity/account";
import { Account, BlockTag, ec, hash, num, type Call, type ProviderInterface } from "starknet";
import { executeGameplayAccountTransaction } from "../client/submit";
import { operatorRequest } from "./operator-request";
import { resolveGameTransactionResourceBounds } from "./transaction-resource-bounds";
export { operatorRequest } from "./operator-request";

/**
 * A player's gameplay account on a shard: `RealmsAccount` (contracts/l3/player-account), deployed from no deployer with
 * salt = Realms id and constructor `(realms_id, guardian_public_key)`, so it has one address on every shard that shares
 * the class and guardian. Device keys sign `[device_key, r, s]`; a guardian approves each device change.
 * The account's arithmetic (address and guardian message) lives in @realms-world/identity/account, shared with the
 * identity and guardian Workers.
 */

const CONTRACT_NOT_FOUND = 20;
// The account's own state is read where its transactions land: a deployment or device change is pre-confirmed within
// the block, and a read of the last closed block would ask the guardian again with a stale counter.
const ACCOUNT_STATE = BlockTag.PRE_CONFIRMED;
/**
 * An account transaction's details, like every native submit's: no tip, so no tip estimate reads recent blocks, and the
 * shard's fixed fee-free bounds, so no fee estimate is sent. The chain charges no fee, and the stamping RPC counts each
 * estimate against the caller's account-operation allowance.
 */
const accountTransactionDetails = (shard: RealmsAccountShard) => ({
  tip: 0,
  resourceBounds: resolveGameTransactionResourceBounds(BigInt(shard.l2GasBound)),
});
const DEVICE_KEY_STORAGE_KEY = "realms:device-key";
const RECEIPT_POLL_MS = 250;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface DeviceKey {
  privateKey: string;
  publicKey: string;
}

/** The guardian's `[r, s]` over one device change. */
export type GuardianApproval = (change: DeviceChange) => Promise<string[]>;

export interface RealmsAccountShard extends AccountChain {
  /** The manifest's per-transaction L2 gas bound: a decimal or hex string, or the client's parsed bigint. */
  l2GasBound: bigint | string;
}

/** The identity Worker of the shard's environment, reached with that environment's operator token. */
export interface OperatorIdentity {
  /** The identity API's base, e.g. https://play.dev-realms.party/api. */
  url: string;
  operatorToken: string;
  send?: (url: string, init: RequestInit) => Promise<Response>;
  refused?: (response: Response) => Promise<Error>;
}

/**
 * A bot (the shard's operator, a harness player) enrols through the environment's guardian like any player: the
 * identity Worker's operator route approves its first device, and only on the account the bot's label places.
 */
export const approveBotDevice =
  (identity: OperatorIdentity, label: string, gamesAddress?: string): GuardianApproval =>
  async (change) => {
    const response = await operatorRequest(
      `${identity.url}/devices/bots`,
      identity.operatorToken,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          label,
          gamesAddress,
          chainId: change.chainId,
          account: change.account,
          action: change.action,
          deviceKey: change.deviceKey,
          counter: change.counter,
        }),
      },
      identity.send,
    );
    if (!response.ok) {
      if (identity.refused) throw await identity.refused(response);
      throw new Error(`Bot device approval for ${change.account} refused: ${response.status} ${await response.text()}`);
    }
    return ((await response.json()) as { signature: string[] }).signature;
  };

/** A bot's gameplay account on one shard, named by its label and joined with the guardian's approval. */
export const joinBotAccount = (input: {
  provider: ProviderInterface;
  shard: RealmsAccountShard;
  label: string;
  device: DeviceKey;
  identity: OperatorIdentity;
}): Promise<Account> =>
  joinRealmsAccount({
    provider: input.provider,
    shard: input.shard,
    realmsId: botRealmsId(input.label),
    device: input.device,
    approve: approveBotDevice(input.identity, input.label, input.shard.contracts.games),
  });

export const deviceKeyOf = (privateKey: string): DeviceKey => ({
  privateKey,
  publicKey: ec.starkCurve.getStarkKey(privateKey),
});

/** One device key per browser origin, shared by every shard and every Realms account signed in on it. */
export function getOrCreateDeviceKey(storage: StorageLike): DeviceKey {
  const stored = storage.getItem(DEVICE_KEY_STORAGE_KEY);
  if (stored !== null) return deviceKeyOf(parseStoredDeviceKey(stored));
  const privateKey = `0x${Array.from(starknetKeyUtils.randomPrivateKey(), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  storage.setItem(DEVICE_KEY_STORAGE_KEY, JSON.stringify({ privateKey, version: 1 }));
  return deviceKeyOf(privateKey);
}

/** A removed device returns only as a new one: the next sign-in on this browser makes a fresh key. */
export function forgetDeviceKey(storage: StorageLike): void {
  storage.removeItem(DEVICE_KEY_STORAGE_KEY);
}

/**
 * Makes this device a signer of the player's account on one shard: deploys the account with the device as its first
 * key, or adds the device to an account another device deployed. Either way the transaction carries the guardian's
 * approval in a five-felt signature, which the account applies while validating it.
 */
export function joinRealmsAccount(input: JoinInput): Promise<Account> {
  const address = playerAccountOn(input.shard, input.realmsId);
  const key = `${input.shard.chainId}:${address}:${input.device.publicKey}`;
  // One join per device and account at a time: a second caller (the game route mounting the sync again) waits for the
  // first instead of asking the guardian for the same counter and sending a transaction the account refuses.
  let join = joinsInFlight.get(key);
  if (!join) {
    join = (isPermanentChain(input.shard.chainId) ? joinThroughRelay : joinOnce)(input, address).finally(() =>
      joinsInFlight.delete(key),
    );
    joinsInFlight.set(key, join);
  }
  return join;
}

const joinsInFlight = new Map<string, Promise<Account>>();

interface JoinInput {
  provider: ProviderInterface;
  shard: RealmsAccountShard;
  realmsId: string;
  device: DeviceKey;
  approve: GuardianApproval;
}

const JOIN_ASKS = 4;

async function joinThroughRelay({ provider, shard, device, approve }: JoinInput, address: string): Promise<Account> {
  const account = realmsAccount(provider, address, device);
  const readState = () =>
    joinStep("account_join_read_failed", () => readJoinState(provider, shard, address, device.publicKey));
  let state = await readState();
  for (let ask = 1; !state.joined; ask += 1) {
    const counter = state.counter + 1;
    try {
      await approve({ chainId: shard.chainId, account: address, action: "ADD", deviceKey: device.publicKey, counter });
      state = { ...state, joined: true };
    } catch (error) {
      const refusal = (error as { code?: unknown }).code;
      if (refusal === "device_limit") throw new DeviceLimitError();
      if (refusal === "device_revoked") throw new DeviceRemovedError(address);
      if (refusal !== "device_counter_moved" || ask === JOIN_ASKS) throw error;
      state = await readState();
    }
  }
  if (state.accountClass !== state.approvedClass)
    await sendNumbered(account, { contractAddress: address, entrypoint: "upgrade", calldata: [] }, shard).catch(
      (error: unknown) => console.error("account_upgrade_failed", error),
    );
  return account;
}

async function readJoinState(
  provider: ProviderInterface,
  shard: RealmsAccountShard,
  address: string,
  deviceKey: string,
) {
  const ofNewAccount =
    <T>(value: T) =>
    (error: unknown) => {
      if (rpcErrorCode(error) === CONTRACT_NOT_FOUND) return value;
      throw error;
    };
  const [joined, counter, accountClass, authentication] = await Promise.all([
    isDevice(provider, address, deviceKey).catch(ofNewAccount(false)),
    deviceChangeCounter(provider, address).catch(ofNewAccount(0)),
    provider.getClassHashAt(address, ACCOUNT_STATE).catch(ofNewAccount(shard.accountClassHash)),
    provider.callContract({ contractAddress: shard.contracts.games!, entrypoint: "authentication" }, ACCOUNT_STATE),
  ]);
  return { joined, counter, accountClass: BigInt(accountClass), approvedClass: BigInt(authentication[1]!) };
}

async function joinOnce({ provider, shard, realmsId, device, approve }: JoinInput, address: string): Promise<Account> {
  const approval = (counter: number) =>
    approve({ chainId: shard.chainId, account: address, action: "ADD", deviceKey: device.publicKey, counter });

  if (
    !(await joinStep("account_join_read_failed", () => isAccountDeployed(provider, address, shard.accountClassHash)))
  ) {
    const deployer = realmsAccount(provider, address, device, await approval(1));
    const deployed = await joinStep("account_join_deploy_failed", () =>
      deployer.deployAccount(
        {
          classHash: shard.accountClassHash,
          constructorCalldata: [realmsId, shard.guardianPublicKey],
          addressSalt: realmsId,
          contractAddress: address,
        },
        accountTransactionDetails(shard),
      ),
    );
    await joinStep("account_join_receipt_failed", () =>
      provider.waitForTransaction(deployed.transaction_hash, { retryInterval: RECEIPT_POLL_MS }),
    );
  } else if (
    !(await joinStep("account_join_device_read_failed", () => isDevice(provider, address, device.publicKey)))
  ) {
    // A device the player removed never adds itself back; it returns only as a new device after a fresh sign-in.
    if (await joinStep("account_join_events_failed", () => wasRevoked(provider, address, device.publicKey)))
      throw new DeviceRemovedError(address);
    const counter = (await joinStep("account_join_counter_failed", () => deviceChangeCounter(provider, address))) + 1;
    const joining = realmsAccount(provider, address, device, await approval(counter));
    const joined = await joinStep("account_join_device_add_failed", () =>
      sendNumbered(joining, isDeviceCall(address, device.publicKey), shard),
    ).catch(async (error: unknown) => {
      if (rpcErrorCode(error) === -32010) {
        const devices = await joinStep("account_join_events_failed", () => listDevices(provider, address));
        if (devices.length >= 8) throw new DeviceLimitError();
      }
      throw error;
    });
    await joinStep("account_join_receipt_failed", () =>
      provider.waitForTransaction(joined.transaction_hash, { retryInterval: RECEIPT_POLL_MS }),
    );
  }
  return realmsAccount(provider, address, device);
}

/** Join diagnostics name the failed boundary without exposing an RPC payload or a device key. */
export const accountJoinErrors = [
  "operator_redirect_refused",
  "account_join_read_failed",
  "account_join_deploy_failed",
  "account_join_receipt_failed",
  "account_join_device_read_failed",
  "account_join_events_failed",
  "account_join_counter_failed",
  "account_join_device_add_failed",
] as const;

async function joinStep<T>(code: (typeof accountJoinErrors)[number], run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (cause) {
    throw new Error(code, { cause });
  }
}

/** A refused device addition confirmed against the account's active devices on this chain. */
export class DeviceLimitError extends Error {
  constructor() {
    super("This account is signed in on 8 devices.");
  }
}

export class DeviceRemovedError extends Error {
  constructor(readonly account: string) {
    super("This device was removed. Sign in again.");
  }
}

const DEVICE_ADDED = num.toHex(hash.starknetKeccak("DeviceAdded"));
const DEVICE_REVOKED = num.toHex(hash.starknetKeccak("DeviceRevoked"));

/** The account's devices on one shard, from its DeviceAdded and DeviceRevoked events in order. */
async function listDevices(provider: ProviderInterface, address: string): Promise<string[]> {
  const devices = new Set<string>();
  for (const { kind, deviceKey } of await deviceChanges(provider, address)) {
    if (kind === DEVICE_ADDED) devices.add(deviceKey);
    else devices.delete(deviceKey);
  }
  return [...devices];
}

async function wasRevoked(provider: ProviderInterface, address: string, deviceKey: string): Promise<boolean> {
  const key = num.toHex(deviceKey);
  return (await deviceChanges(provider, address)).some(
    (change) => change.kind === DEVICE_REVOKED && change.deviceKey === key,
  );
}

export interface AccountDevice {
  account: string;
  deviceKey: string;
}

export async function readDevicesOfEveryAccount(provider: ProviderInterface): Promise<AccountDevice[]> {
  const devices = new Map<string, AccountDevice>();
  for (const { kind, account, deviceKey } of await deviceChanges(provider)) {
    const device = `${account}:${deviceKey}`;
    if (kind === DEVICE_ADDED) devices.set(device, { account, deviceKey });
    else devices.delete(device);
  }
  return [...devices.values()];
}

async function deviceChanges(provider: ProviderInterface, address?: string) {
  const changes: (AccountDevice & { kind: string })[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await provider.getEvents({
      ...(address ? { address } : {}),
      keys: [[DEVICE_ADDED, DEVICE_REVOKED]],
      from_block: { block_number: 0 },
      to_block: ACCOUNT_STATE,
      chunk_size: 100,
      ...(continuationToken ? { continuation_token: continuationToken } : {}),
    });
    for (const event of page.events)
      changes.push({
        kind: num.toHex(event.keys[0]),
        account: event.from_address,
        deviceKey: num.toHex(event.keys[1]),
      });
    continuationToken = page.continuation_token;
  } while (continuationToken);
  return changes;
}

/** One shard's part of an account-wide device operation: where the account lives there and how to reach it. */
export interface DeviceShard extends RealmsAccountShard {
  url: string;
  provider: ProviderInterface;
}

/** A shard whose part of an account-wide device operation failed, named with its reason, never hidden. */
export async function readAccountDevices(address: string, shard: DeviceShard): Promise<string[]> {
  return listDevices(shard.provider, address);
}

export async function revokeAccountDevice({
  shard,
  account,
  deviceKey,
  revoke,
}: {
  shard: Pick<DeviceShard, "provider" | "chainId">;
  account: string;
  deviceKey: string;
  revoke: (change: DeviceChange) => Promise<unknown>;
}): Promise<void> {
  const counter = (await deviceChangeCounter(shard.provider, account)) + 1;
  await revoke({ chainId: shard.chainId, account, action: "REVOKE", deviceKey, counter });
}

const realmsAccount = (provider: ProviderInterface, address: string, device: DeviceKey, approval?: string[]) =>
  new Account({ provider, address, signer: new DeviceSigner(device, approval), cairoVersion: "1" });

/**
 * A device change the account sends itself, numbered by the account's one nonce owner (the gameplay queue in
 * client/submit), so it takes the nonce after this browser's plays and never one of theirs. Its signer, and with it the
 * guardian's approval, is the account's own; the queue only numbers and sends it.
 */
const sendNumbered = (account: Account, call: Call, shard: RealmsAccountShard) =>
  executeGameplayAccountTransaction({
    account,
    calls: call,
    shard: { chainId: shard.chainId, l2GasBound: BigInt(shard.l2GasBound) },
  });

const isDeviceCall = (address: string, deviceKey: string) => ({
  contractAddress: address,
  entrypoint: "is_device",
  calldata: [deviceKey],
});

async function isDevice(provider: ProviderInterface, address: string, deviceKey: string): Promise<boolean> {
  const [result] = await provider.callContract(isDeviceCall(address, deviceKey), ACCOUNT_STATE);
  if (result === undefined) throw new Error(`Realms account ${address} returned no device answer`);
  return BigInt(result) === 1n;
}

async function deviceChangeCounter(provider: ProviderInterface, address: string): Promise<number> {
  const [counter] = await provider.callContract(
    { contractAddress: address, entrypoint: "device_change_counter" },
    ACCOUNT_STATE,
  );
  if (counter === undefined) throw new Error(`Realms account ${address} returned no device counter`);
  return Number(BigInt(counter));
}

async function isAccountDeployed(provider: ProviderInterface, address: string, classHash: string): Promise<boolean> {
  try {
    const deployed = await provider.getClassHashAt(address, ACCOUNT_STATE);
    if (BigInt(deployed) !== BigInt(classHash))
      throw new Error(`Account ${address} runs class ${deployed}, expected ${classHash}`);
    return true;
  } catch (error) {
    if (rpcErrorCode(error) === CONTRACT_NOT_FOUND) return false;
    throw error;
  }
}

function parseStoredDeviceKey(serialized: string): string {
  const record = JSON.parse(serialized) as { privateKey?: unknown; version?: unknown };
  if (record.version !== 1 || typeof record.privateKey !== "string")
    throw new Error(`Invalid device key record at ${DEVICE_KEY_STORAGE_KEY}`);
  return record.privateKey;
}

function rpcErrorCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const value = error as { code?: unknown; baseError?: unknown; cause?: unknown };
  return typeof value.code === "number" ? value.code : (rpcErrorCode(value.baseError) ?? rpcErrorCode(value.cause));
}
