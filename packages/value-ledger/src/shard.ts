import { DeviceSigner } from "@bibliothecadao/eternum/device-signer";
import { batchRemaining } from "@bibliothecadao/provider/batch-progress";
import { Account, CallData, ec, type Abi, type BlockIdentifier, type Call, type RpcProvider } from "starknet";
import { gameplayRejection } from "@bibliothecadao/provider";
import { resolveGameTransactionResourceBounds } from "@bibliothecadao/eternum/shard-fees";
import { readConfirmedLedgerHead } from "./codecs";
import { isDeployedAt, rpcAt } from "./rpc";
import { assertAbiArguments, readShardAbi } from "./shard-abi";
import type { AdminEntrypointName, GameEntrypointName } from "./shard-entrypoints";
import wireIds from "../../../contracts/l3/world-native/schema/wire-ids.json";

export interface ShardTarget {
  rpcUrl: string;
  chainId: string;
  gamesAddress: string;
  accountAddress: string;
  privateKey: string;
}

type Signer = Pick<ShardTarget, "chainId" | "accountAddress">;

const transactionsInFlight = new Map<string, Promise<void>>();
const nextNonces = new Map<string, bigint>();
const signerKey = (signer: Signer) => `${BigInt(signer.chainId)}:${BigInt(signer.accountAddress)}`;

export function oneTransactionAtATime<T>(signer: Signer, send: () => Promise<T>): Promise<T> {
  const key = signerKey(signer);
  const sent = (transactionsInFlight.get(key) ?? Promise.resolve()).then(send);
  const settled = sent.then(
    () => undefined,
    () => undefined,
  );
  transactionsInFlight.set(key, settled);
  void settled.then(() => {
    if (transactionsInFlight.get(key) === settled) transactionsInFlight.delete(key);
  });
  return sent;
}

/** Administrative invokes and stamped play use the same approved device and public RPC, with no fee estimation. */
export class ShardOperator {
  readonly provider: RpcProvider;
  private readonly account: Account;
  private adminAbi?: Promise<Abi>;
  private bound?: Promise<bigint>;
  constructor(readonly target: ShardTarget) {
    this.provider = rpcAt(target.rpcUrl);
    this.account = new Account({
      provider: this.provider,
      address: target.accountAddress,
      signer: new DeviceSigner({
        privateKey: target.privateKey,
        publicKey: ec.starkCurve.getStarkKey(target.privateKey),
      }),
      cairoVersion: "1",
    });
  }
  async head() {
    if (BigInt(await this.provider.getChainId()) !== BigInt(this.target.chainId))
      throw new Error("shard_chain_differs");
    const block = await readConfirmedLedgerHead(this.provider);
    return { block_number: block.number, block_hash: block.hash, timestamp: block.time };
  }

  async view<A>(entrypoint: string, calldata: readonly (string | number | bigint)[], at?: BlockIdentifier): Promise<A> {
    const head = at ?? (await this.head()).block_number;
    const codec = await this.codec(head);
    const fields = await this.provider.callContract(
      { contractAddress: this.target.gamesAddress, entrypoint, calldata: calldata.map(String) },
      head,
    );
    const value = codec.parse(entrypoint, fields);
    return (
      value && typeof value === "object" && Object.keys(value).length === 1 && "" in value ? value[""] : value
    ) as A;
  }
  async admin(entrypoint: AdminEntrypointName, args: Record<string, unknown>) {
    return this.invokeGames(entrypoint, ...(await this.adminCall(entrypoint, args)));
  }
  isDeployed(address: string) {
    return isDeployedAt(this.provider, address, "pre_confirmed");
  }
  async revokeDevice(account: string, deviceKey: string, signature: readonly [string, string]) {
    return this.invoke(
      { contractAddress: account, entrypoint: "revoke_device", calldata: [deviceKey, ...signature] },
      await this.gasBound(),
    );
  }
  async joinDevice(realmsId: string, deviceKey: string, signature: readonly [string, string]) {
    const { gamesAddress } = this.target;
    return this.invoke(
      { contractAddress: gamesAddress, entrypoint: "join", calldata: [realmsId, deviceKey, ...signature] },
      await this.gasBound(),
      executedReceipt,
    );
  }
  private async adminCall(entrypoint: AdminEntrypointName, args: Record<string, unknown>): Promise<[string[], bigint]> {
    this.adminAbi ??= this.head().then(({ block_number }) =>
      readShardAbi(this.provider, this.target.gamesAddress, block_number),
    );
    const abi = await this.adminAbi;
    assertAbiArguments(abi, entrypoint, args);
    const calldata = new CallData(abi).compile(entrypoint, args as Parameters<CallData["compile"]>[1]);
    return [calldata, await this.gasBound()];
  }
  /** The shard's per-transaction gas bound, fixed at its deployment: read once per operator. */
  private gasBound() {
    this.bound ??= this.view<bigint>("l2_gas_bound", []);
    return this.bound;
  }
  async pins(gameId: number): Promise<PlayPins> {
    return {
      gameId,
      release: await this.view<bigint>("game_release", [gameId]),
      l2GasBound: await this.gasBound(),
    };
  }
  async seatBlitzRoster(gameId: number) {
    const pins = await this.pins(gameId);
    while (await this.playBatch(pins, "SeatBlitzRoster"));
  }
  async raiseHyperstructure(gameId: number, { alt, x, y }: TileSite) {
    await this.play(await this.pins(gameId), "RaiseHyperstructure", Number(alt), x, y);
  }
  async settleGame(gameId: number) {
    while (!(await this.view<{ settled: boolean }>("game", [gameId])).settled) {
      const remaining = await this.playBatch(await this.pins(gameId), "MarkGameSettled");
      if (!remaining && !(await this.view<{ settled: boolean }>("game", [gameId])).settled)
        throw new Error("point_settlement_not_complete");
    }
  }
  private async playBatch(pins: PlayPins, name: OperatorCommand) {
    const { events, transactionHash } = await this.play(pins, name);
    return batchRemaining(events, this.target.gamesAddress, transactionHash, {
      gameId: pins.gameId,
      missing: "reject",
    });
  }
  private play(pins: PlayPins, name: OperatorCommand, ...fields: number[]) {
    return this.invokeGames("play", playCalldata(pins, name, fields), pins.l2GasBound);
  }
  private async codec(head: BlockIdentifier) {
    return new CallData(await readShardAbi(this.provider, this.target.gamesAddress, head));
  }
  private invokeGames(entrypoint: GameEntrypointName, calldata: string[], bound: bigint) {
    return this.invoke({ contractAddress: this.target.gamesAddress, entrypoint, calldata }, bound);
  }
  private async invoke(call: Call, bound: bigint, receiptOf = closedBlockReceipt) {
    const submitted = await oneTransactionAtATime(this.target, () => this.submitInNonceOrder(call, bound));
    const receipt = await receiptOf(this.provider, submitted.transaction_hash).catch((error: unknown) => {
      if (error instanceof Error && error.message === RECEIPT_UNAVAILABLE) nextNonces.delete(signerKey(this.target));
      throw error;
    });
    const refusal = gameplayRejection(receipt.events, this.target.gamesAddress, submitted.transaction_hash);
    if (refusal) throw new Error(`gameplay_refused:${refusal.reason}`);
    return { transactionHash: submitted.transaction_hash, events: receipt.events };
  }
  private async submitInNonceOrder(call: Call, bound: bigint) {
    const key = signerKey(this.target);
    const nonce =
      nextNonces.get(key) ??
      BigInt(await this.provider.getNonceForAddress(this.target.accountAddress, "pre_confirmed"));
    try {
      const submitted = await this.submit(call, bound, nonce);
      nextNonces.set(key, nonce + 1n);
      return submitted;
    } catch (error) {
      nextNonces.delete(key);
      throw error;
    }
  }
  private submit(call: Call, bound: bigint, nonce: bigint) {
    return this.account.execute(call, {
      nonce,
      tip: 0,
      resourceBounds: resolveGameTransactionResourceBounds(bound),
      paymasterData: [],
      accountDeploymentData: [],
      nonceDataAvailabilityMode: "L1",
      feeDataAvailabilityMode: "L1",
    });
  }
}

type OperatorCommand = "MarkGameSettled" | "SeatBlitzRoster" | "RaiseHyperstructure";

const wireIdOf = (name: OperatorCommand) => {
  const command = wireIds.commands.find((candidate) => candidate.name === name && !candidate.retired);
  if (!command) throw new Error(`${name} has no wire id`);
  return command.id;
};

const playCalldata = (pins: PlayPins, name: OperatorCommand, fields: readonly number[]) => {
  const command = [wireIdOf(name), ...fields];
  return [pins.gameId, pins.release, command.length, ...command].map(String);
};

export interface TileSite {
  alt: boolean;
  x: number;
  y: number;
}

export interface PlayPins {
  gameId: number;
  release: bigint;
  l2GasBound: bigint;
}

const CLOSED = ["ACCEPTED_ON_L2", "ACCEPTED_ON_L1"] as const;
const EXECUTED = ["PRE_CONFIRMED", ...CLOSED] as const;
const RECEIPT_UNAVAILABLE = "shard_receipt_unavailable";
const closedBlockReceipt = (provider: RpcProvider, transactionHash: string) =>
  pollReceipt(provider, transactionHash, CLOSED, 250, 30_000);
const executedReceipt = (provider: RpcProvider, transactionHash: string) =>
  pollReceipt(provider, transactionHash, EXECUTED, 100, 5_000);

/** The public proxy masks missing receipts; polling transport errors is bounded and never assumes inclusion. */
const pollReceipt = async (
  provider: RpcProvider,
  transactionHash: string,
  finality: readonly string[],
  intervalMs: number,
  waitMs: number,
) => {
  for (let waited = 0; waited < waitMs; waited += intervalMs) {
    let receipt;
    try {
      receipt = await provider.getTransactionReceipt(transactionHash);
    } catch {
      /* Retry the same hash. */
    }
    if (receipt && "finality_status" in receipt && finality.includes(receipt.finality_status)) {
      if (receipt.isReverted())
        throw new Error("shard_invoke_reverted", {
          cause: "revert_reason" in receipt ? receipt.revert_reason : undefined,
        });
      return receipt;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(RECEIPT_UNAVAILABLE);
};
