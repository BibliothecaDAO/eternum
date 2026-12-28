import { cosignerClient } from "./cosigner-client";
import type { HeldRealm } from "@realms-world/identity";
import {
  handleHeldRealmsRequest,
  handleRealmEntryRequest,
  registerHomeSource,
  type RealmEntryClaim,
} from "./realm-entry";
import {
  carryGlory,
  creditFriendFragments,
  creditFriendPack,
  DirectSealGrant,
  FriendCredit,
  GloryCarry,
  grantDirectSeal,
  grantSkin,
  grantStarknetWallet,
  PackCredit,
  SkinGrant,
  StarknetWalletGrant,
} from "./fragment-credit";
import { DeviceJoin, DeviceRemoval, joinDevice, removeDevice } from "./device-change";
import { PlayerRequestError } from "@realms-world/value-ledger/player-request";
import { joinShardOperator } from "./shard-account";
import { decodeRelaySettings, ledgerAddress, ledgerContractOf, type RelaySettings } from "./environment";
import { bindLedgerState, ledgerOrNull, ledgerStateName } from "./ledger-state";
import {
  relayAccountAddress,
  officialChain,
  requireActiveChain,
  readRegisteredShard,
  serviceFailure,
  type ShardDirectory,
  type LedgerSlotKey,
} from "@realms-world/value-ledger";
import { ShardOperator } from "@realms-world/value-ledger/shard";
import { ledgerBatches } from "./ledger-batches";
import { isLedgerReadTick, valuePlaneAddress } from "@realms-world/chain";
import { beginCause, causeDue, completeCause, raiseCause, retryCause } from "./ledger-cause";
import { onIdentityChain } from "./ledger-chain";
import { refundSlotOnLedger } from "./blitz-launch";
import { ShardReader, shardConnection } from "./shard-rpc";
import { keepDeepPaid } from "./deep-upkeep";
import { settleEndedGames } from "./game-end";
import { runShardJobs, type JobFailure, type ShardJob, type ShardJobName } from "./shard-jobs";
import { raceReceiptKey, settleFinishedRaces, settleRace, type RaceReceipt, type RaceSettlement } from "./race-rewards";
import { frontierReceiptBindings } from "./frontier-binding";
import { durableFinalFacts } from "./final-facts";
import { shardWithdrawalPorts } from "./shard-withdrawals";
import { chestLedgerReads, finishChestOnLedger } from "./chest-ledger";
import { DurableChestStore, finishChestNow, finishRequestedChests } from "./chests";
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import { Effect, Option, Result, Schema, Semaphore } from "effect";
import { ledgerPaymentRead, ledgerPaymentProof, ledgerWithdrawalVoided, ledgerResetPayments } from "./chain";
import { presentsOperatorToken } from "@realms-world/identity";
import { identityAdapter } from "./adapters";
import { runRelay } from "./relay";
import { EVERY_WITHDRAWAL, RELAY_FRESH_SECONDS, heldPayout } from "./payout-answers";
import { DurableRelayStore } from "./state";
import { RelayFailure, relayOperation, relayServiceErrors, type RelayPorts } from "./ports";

type RegisteredShard = Awaited<ReturnType<typeof readRegisteredShard>>;
interface RelayEnv extends RelaySettings {
  IDENTITY_HTTP: Fetcher;
  ROSTER_MONITOR: {
    ledgerWritten(): Promise<void>;
  };
  IDENTITY: ShardDirectory & {
    l2ChainId(): Promise<string>;
    holdsRealm(wallet: string, realmId: number): Promise<boolean>;
    heldRealmsWithMaps(wallet: string): Promise<HeldRealm[]>;
    recordPayDecisions(decisions: import("@realms-world/identity").LedgerPayDecision[]): Promise<void>;
    linkedWallet(id: string): Promise<string | null>;
    authenticate(cookie: string): Promise<{ realmsId: string } | null>;
    accountForRealmsId(id: string): Promise<string | null>;
    realmsIdForAccount(account: string): Promise<string | null>;
    payoutWallets(accounts: string[]): Promise<Record<string, string | null>>;
  };
  RELAY: DurableObjectNamespace<ValueRelay>;
}

const LEDGER_TICK_DUE = "ledgerTick:due";
const RECONCILE_DUE = "reconcile:due";
const RECONCILE_RETRY_SECONDS = 60;

const ledgerTickFinished = (observation: {
  chests: { failed: number; pending: number } | null;
  chest_error?: string | null;
}) =>
  observation.chests !== null &&
  !observation.chest_error &&
  observation.chests.failed === 0 &&
  observation.chests.pending === 0;

const PAYOUT_JOBS = ["settle ended games", "pay race rewards"] as const satisfies readonly ShardJobName[];

/** A single transaction stream per official chain, isolated from the shard host. */
export class ValueRelay extends DurableObject<RelayEnv> {
  private readonly ledgerSigning = Semaphore.makeUnsafe(1);
  private readonly ingesting = Semaphore.makeUnsafe(1);
  private readonly store = new DurableRelayStore(this.ctx.storage);
  private readonly chests = new DurableChestStore(this.ctx.storage);
  private deviceOperator: { url: string; operator: ShardOperator } | undefined;
  private readonly joins = new Map<string, Promise<OperatorAnswer>>();

  private ledgerPermit<A, E>(operation: Effect.Effect<A, E>, chains: readonly string[] = []) {
    return this.ledgerSigning.withPermit(
      relayOperation("verify official value chain", async () => {
        for (const chain of new Set(chains)) await requireActiveChain(this.env.IDENTITY, chain);
      }).pipe(Effect.andThen(onIdentityChain(this.env.L2_RPC_URL, this.env.IDENTITY, operation))),
    );
  }
  /** The relay's own write is the cause to read the ledger again, here and in the monitor, without waiting for the hour. */
  private async ledgerWritten() {
    await raiseCause(this.ctx.storage, LEDGER_TICK_DUE);
    try {
      await this.env.ROSTER_MONITOR.ledgerWritten();
    } catch {
      /* The hourly audit still reads what a lost notice announced. */
    }
  }
  async ledgerTickIfDue(hourly: boolean) {
    const began = await beginCause(this.ctx.storage, LEDGER_TICK_DUE, hourly);
    if (!began) return null;
    try {
      const observation = await this.ledgerTick();
      if (ledgerTickFinished(observation)) await completeCause(this.ctx.storage, began);
      else await retryCause(this.ctx.storage, began);
      return observation;
    } catch (error) {
      await retryCause(this.ctx.storage, began);
      throw error;
    }
  }
  async ledgerTick() {
    const relay = this;
    return Effect.runPromise(
      this.ingesting.withPermit(
        Effect.gen(function* () {
          const bound = yield* Effect.result(
            relayOperation("bind ledger state", () =>
              bindLedgerState(
                relay.ctx.storage,
                ledgerOrNull(() => ledgerAddress(relay.env.ENVIRONMENT)),
              ),
            ),
          );
          if (Result.isFailure(bound)) {
            const reason = bound.failure.operation;
            const observation = { checked_at: Math.floor(Date.now() / 1000), chests: null, chest_error: reason };
            yield* relayOperation("publish relay health", () => relay.ctx.storage.put("lastTick", observation));
            return observation;
          }
          const chests = yield* Effect.result(
            relayEffect("ledger chests unavailable", () =>
              finishRequestedChests(
                chestPortsOf(relay.env, (effect) => relay.ledgerPermit(effect)),
                relay.chests,
              ),
            ),
          );
          const observation = {
            checked_at: Math.floor(Date.now() / 1000),
            chests: Result.isSuccess(chests) ? chests.success : null,
            chest_error: Result.isFailure(chests) ? chests.failure.operation : null,
          };
          yield* relayOperation("publish relay health", () => relay.ctx.storage.put("lastTick", observation));
          return observation;
        }),
      ),
    );
  }
  /** A player's chest, finished now if its draw is readable: the page asks rather than wait for the next tick. */
  finishChest(tokenId: string) {
    return Effect.runPromise(
      finishChestNow(
        chestPortsOf(this.env, (effect) => this.ledgerPermit(effect)),
        tokenId,
      ),
    );
  }
  /** An operator's action (a voided report, a reset) is the cause to ask the ledger about held claims at the next tick. */
  async requestReconcile() {
    await raiseCause(this.ctx.storage, RECONCILE_DUE);
  }
  async tick(chainId?: string, hourly = false) {
    const reconciling = await beginCause(this.ctx.storage, RECONCILE_DUE, hourly);
    const reconcile = reconciling !== null;
    const chain = chainId ?? (await this.ctx.storage.get<string>("chain"));
    if (!chain) return { status: "unavailable" as const, reason: "actor_chain_unbound" };
    const relay = this;
    const outcome = await Effect.runPromise(
      Effect.result(
        this.ingesting.withPermit(
          relayOperation("advance official shard", async () => {
            const ports = await relay.portsFor(chain);
            await Effect.runPromise(
              relayOperation("relay_account_join_failed", () => joinShardOperator(relay.env, chain)),
            );
            await relay.ctx.storage.put(DEVICE_SEEN_AT, Date.now());
            const previous = await relay.ctx.storage.get<string>("chain");
            if (previous && BigInt(previous) !== BigInt(chain)) throw new Error("actor_chain_differs");
            await relay.ctx.storage.put("chain", chain);
            const value = await Effect.runPromise(
              Effect.result(
                onIdentityChain(
                  relay.env.L2_RPC_URL,
                  relay.env.IDENTITY,
                  runRelay(chain, ports, relay.store, reconcile),
                ),
              ),
            );
            const failures = await relay.runShardJobs(chain);
            const observation = {
              checked_at: Math.floor(Date.now() / 1000),
              job_failures: failures,
              value: Result.isSuccess(value)
                ? value.success
                : { status: "unavailable", reason: value.failure.operation },
            };
            await relay.ctx.storage.put("shardTick", observation);
            await relay.store.noteAnswers([
              { payout: EVERY_WITHDRAWAL, reason: "reason" in observation.value ? observation.value.reason : null },
              ...PAYOUT_JOBS.map((job) => ({
                payout: job,
                reason: failures.find((failure) => failure.job === job)?.cause ?? null,
              })),
            ]);
            if (reconciling) {
              const done =
                Result.isSuccess(value) &&
                value.success.status === "ready" &&
                value.success.reconciled &&
                failures.length === 0;
              if (done) await completeCause(relay.ctx.storage, reconciling);
              else await retryCause(relay.ctx.storage, reconciling, RECONCILE_RETRY_SECONDS);
            }
            if (Result.isSuccess(value) && value.success.status === "ready" && value.success.more)
              await relay.ctx.storage.setAlarm(Date.now());
            return observation;
          }),
        ),
      ),
    );
    if (Result.isSuccess(outcome)) return outcome.success;
    const observation = {
      checked_at: Math.floor(Date.now() / 1000),
      value: { status: "unavailable", reason: outcome.failure.operation },
    };
    await this.ctx.storage.put("shardTick", observation);
    await this.store.noteAnswers([{ payout: EVERY_WITHDRAWAL, reason: outcome.failure.operation }]);
    if (reconciling) await retryCause(this.ctx.storage, reconciling, RECONCILE_RETRY_SECONDS);
    return observation;
  }
  private shardTarget(shard: RegisteredShard) {
    return {
      ...shardConnection(shard),
      accountAddress: relayAccountAddress(shard),
      privateKey: this.env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
    };
  }
  private async runShardJobs(chainId: string) {
    const shard = await readRegisteredShard(this.env.IDENTITY, chainId);
    const target = this.shardTarget(shard);
    const finals = durableFinalFacts(this.ctx.storage);
    return runShardJobs(
      {
        "settle ended games": () => settleEndedGames(target, shard.url),
        "pay race rewards": () =>
          settleFinishedRaces(target, shard.url, finals, (settlement) => ledgerOf(this.env).settleRace(settlement)),
        "keep the Deep paid": () => keepDeepPaid(target, shard.url),
      } satisfies Record<ShardJobName, ShardJob>,
      secretsOf(this.env),
    );
  }
  async settleRace(settlement: RaceSettlement) {
    return Effect.runPromise(
      this.ledgerPermit(
        relayOperation("settle race rewards", () =>
          settleRace(raceLedgerOf(this.env), settlement, {
            cosigner: cosignerClient(this.env.COSIGNER_URL, this.env.COSIGNER_TOKEN),
            payoutWallets: (owners) => this.env.IDENTITY.payoutWallets([...owners]),
            noteAnswers: (answers) => this.store.noteAnswers(answers),
            keepReceipt: (receipt) => this.ctx.storage.put(raceReceiptKey(receipt.chainId, receipt.gameId), receipt),
          }),
        ),
        [settlement.chainId],
      ),
    );
  }
  async raceReceipt(chainId: string, gameId: number) {
    return (await this.ctx.storage.get<RaceReceipt>(raceReceiptKey(chainId, gameId))) ?? null;
  }
  async alarm() {
    await this.tick();
  }
  private async portsFor(chainId: string) {
    const bound = await this.ctx.storage.get<string>("chain");
    if (bound && BigInt(bound) !== BigInt(chainId)) throw new Error("actor_chain_differs");
    await requireActiveChain(this.env.IDENTITY, chainId);
    const shard = await readRegisteredShard(this.env.IDENTITY, chainId);
    return relayPortsOf(this.env, shard, this.ctx.storage);
  }
  async reportMany(rows: readonly import("./ports").Withdrawal[]) {
    return this.announcingPaid(
      await Effect.runPromise(
        this.ledgerPermit(
          relayEffect("reportMany ledger claims", () =>
            ledgerBatches(
              ledgerCredentialsOf(this.env),
              (decisions) => this.env.IDENTITY.recordPayDecisions(decisions),
              cosignerClient(this.env.COSIGNER_URL, this.env.COSIGNER_TOKEN),
            ).reportMany(rows),
          ),
          rows.map((row) => row.chainId),
        ),
      ),
    );
  }
  async payMany(rows: readonly import("./ports").PayableClaim[]) {
    return this.announcingPaid(
      await Effect.runPromise(
        this.ledgerPermit(
          relayEffect("payMany ledger claims", () =>
            ledgerBatches(
              ledgerCredentialsOf(this.env),
              (decisions) => this.env.IDENTITY.recordPayDecisions(decisions),
              cosignerClient(this.env.COSIGNER_URL, this.env.COSIGNER_TOKEN),
            ).payMany(rows),
          ),
          rows.map((row) => row.withdrawal.chainId),
        ),
      ),
    );
  }
  /** A batch that wrote at least one claim is a cause to audit; a batch the ledger refused is not. */
  private async announcingPaid(outcomes: import("./ports").ClaimOutcome[]) {
    if (outcomes.some((outcome) => outcome.error === null)) await this.ledgerWritten();
    return outcomes;
  }
  async shardHealth() {
    const progress = await this.store.progress();
    const observation = await this.ctx.storage.get<{
      checked_at: number;
      value: { status: string };
      job_failures?: readonly JobFailure[];
    }>("shardTick");
    return {
      ...progress,
      ...observation,
      waiting: await this.store.waiting(),
      success:
        observation?.value.status === "ready" &&
        observation.job_failures?.length === 0 &&
        !progress.halted &&
        isFresh((observation?.checked_at ?? 0) * 1000),
    };
  }
  async reset(chainId: string, row: string, reason: string) {
    return Effect.runPromise(
      this.ingesting.withPermit(
        relayOperation("reset relay row", async () => {
          const ports = await this.portsFor(chainId);
          const progress = await this.store.progress();
          if (progress.halted !== row) throw new Error("fault_row_mismatch");
          const payment = await ledgerResetPayments(this.env.L2_RPC_URL, ledgerAddress(this.env.ENVIRONMENT));
          return this.store.resetFromChain(row, reason, {
            head: () => Effect.runPromise(ports.shard.confirmedHead()),
            hash: (number) => Effect.runPromise(ports.shard.blockHash(number)),
            paid: async (withdrawal) =>
              (await Effect.runPromise(onIdentityChain(this.env.L2_RPC_URL, this.env.IDENTITY, payment(withdrawal))))
                ?.paid ?? false,
          });
        }),
      ),
    );
  }
  async ledgerHealth() {
    const observation = await this.ctx.storage.get<{
      checked_at: number;
      chests: { failed: number } | null;
    }>("lastTick");
    const success = observation !== undefined && observation.chests !== null && observation.chests.failed === 0;
    return {
      service: "value-relay",
      success,
      checked_at: observation?.checked_at ?? null,
      jobs: observation ?? null,
      waiting: await this.store.waiting(),
    };
  }
  realmEntry(claim: RealmEntryClaim) {
    return this.operateShard(claim.chainId, (shard) =>
      registerHomeSource(
        {
          connection: shardConnection(shard),
          heraldUrl: shard.url,
          operatorAddress: relayAccountAddress(shard),
          privateKey: this.env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
          identity: this.env.IDENTITY,
        },
        claim,
      ),
    );
  }
  creditFragments(credit: FriendCredit) {
    return this.operateShard(credit.chainId, (shard) =>
      creditFriendFragments(
        {
          connection: shardConnection(shard),
          operatorAddress: relayAccountAddress(shard),
          privateKey: this.env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
          identity: this.env.IDENTITY,
        },
        credit,
      ),
    );
  }
  carryGlory(carry: GloryCarry) {
    return this.operateShard(carry.chainId, (shard) =>
      carryGlory(
        {
          connection: shardConnection(shard),
          operatorAddress: relayAccountAddress(shard),
          privateKey: this.env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
          identity: this.env.IDENTITY,
        },
        carry,
      ),
    );
  }
  grantSkin(grant: SkinGrant) {
    return this.operateShard(grant.chainId, (shard) =>
      grantSkin(
        {
          connection: shardConnection(shard),
          operatorAddress: relayAccountAddress(shard),
          privateKey: this.env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
          identity: this.env.IDENTITY,
        },
        grant,
      ),
    );
  }
  creditPack(credit: PackCredit) {
    return this.operateShard(credit.chainId, (shard) =>
      creditFriendPack(
        {
          connection: shardConnection(shard),
          operatorAddress: relayAccountAddress(shard),
          privateKey: this.env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
          identity: this.env.IDENTITY,
        },
        credit,
      ),
    );
  }
  grantStarknetWallet(grant: StarknetWalletGrant) {
    return this.operateShard(grant.chainId, (shard) =>
      grantStarknetWallet(
        {
          connection: shardConnection(shard),
          operatorAddress: relayAccountAddress(shard),
          privateKey: this.env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
          identity: this.env.IDENTITY,
        },
        grant,
      ),
    );
  }
  grantDirectSeal(grant: DirectSealGrant) {
    return this.operateShard(grant.chainId, (shard) =>
      grantDirectSeal(
        {
          connection: shardConnection(shard),
          operatorAddress: relayAccountAddress(shard),
          privateKey: this.env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
          identity: this.env.IDENTITY,
        },
        grant,
      ),
    );
  }
  joinDevice(join: DeviceJoin): Promise<OperatorAnswer> {
    const key = `${BigInt(join.realmsId)}:${BigInt(join.deviceKey)}`;
    const asked = this.joins.get(key);
    if (asked) return asked;
    const joining = this.changeDevice(join.chainId, "device_join_failed", (operator) => joinDevice(operator, join));
    this.joins.set(key, joining);
    void joining.finally(() => this.joins.delete(key));
    return joining;
  }
  removeDevice(removal: DeviceRemoval) {
    return this.changeDevice(removal.chainId, "device_removal_failed", (operator) => removeDevice(operator, removal));
  }
  private changeDevice<T>(chainId: string, failed: string, change: (operator: ShardOperator) => Promise<T>) {
    return answered(async () => {
      try {
        const changed = await change(await this.deviceOperatorOn(chainId));
        if (await this.ctx.storage.get(DEVICE_CHANGE_FAILED_AT)) await this.ctx.storage.delete(DEVICE_CHANGE_FAILED_AT);
        return changed;
      } catch (error) {
        if (error instanceof PlayerRequestError) throw error;
        this.deviceOperator = undefined;
        await this.ctx.storage.put(DEVICE_CHANGE_FAILED_AT, Date.now());
        console.error(failed, serviceFailure(error, relayServiceErrors, failed, secretsOf(this.env)));
        throw error;
      }
    });
  }
  async takesDevices() {
    const isRecent = async (key: string) => isFresh((await this.ctx.storage.get<number>(key)) ?? 0);
    return (await isRecent(DEVICE_SEEN_AT)) && !(await isRecent(DEVICE_CHANGE_FAILED_AT));
  }
  private async deviceOperatorOn(chainId: string) {
    const { url } = await requireActiveChain(this.env.IDENTITY, chainId);
    if (this.deviceOperator?.url !== url) {
      const shard = await readRegisteredShard(this.env.IDENTITY, chainId);
      this.deviceOperator = { url, operator: new ShardOperator(this.shardTarget(shard)) };
    }
    return this.deviceOperator.operator;
  }
  private operateShard<T>(chainId: string, operate: (shard: RegisteredShard) => Promise<T>) {
    return answered(async () => {
      await this.portsFor(chainId);
      const shard = await readRegisteredShard(this.env.IDENTITY, chainId);
      if ((await this.store.progress()).halted) throw new Error("relay_halted_or_wrong_chain");
      return operate(shard);
    });
  }
  async refundSlot(key: LedgerSlotKey) {
    await this.requireLaunchSlot(key);
    return Effect.runPromise(
      this.ledgerPermit(
        relayEffect("write ledger slot", () => refundSlotOnLedger(ledgerCredentialsOf(this.env), key)),
        [key.chainId],
      ),
    );
  }
  private async requireLaunchSlot(key: LedgerSlotKey) {
    if (!Number.isInteger(key.slotId) || key.slotId <= 0 || key.slotId > 0xffffffff)
      throw new Error("wrong_launch_chain_or_slot");
    await requireActiveChain(this.env.IDENTITY, key.chainId);
  }
  async shardHeld() {
    return (await this.store.held()).map((row) => ({
      kind: row.kind,
      reason: row.reason,
      transactionHash: heldPayout(row).payout,
    }));
  }
  async status() {
    return this.store.progress();
  }
}

type LedgerPermit = <A>(effect: import("./ports").RelayEffect<A>) => import("./ports").RelayEffect<A>;
const relayPortsOf = (env: RelayEnv, shard: RegisteredShard, storage: DurableObjectStorage): RelayPorts => {
  const reader = new ShardReader(shardConnection(shard), storage);
  return {
    identity: identityAdapter(env.IDENTITY),
    ledger: {
      payment: (row) =>
        relayEffect("read ledger payment", () =>
          ledgerPaymentRead(env.L2_RPC_URL, ledgerAddress(env.ENVIRONMENT))(row),
        ),
      paymentProof: (row) =>
        relayEffect("read ledger payment proof", () =>
          ledgerPaymentProof(env.L2_RPC_URL, ledgerAddress(env.ENVIRONMENT))(row),
        ),
      voided: (row) =>
        relayEffect("read ledger voided", () =>
          ledgerWithdrawalVoided(env.L2_RPC_URL, ledgerAddress(env.ENVIRONMENT))(row),
        ),
      reportMany: (rows) => relayOperation("report withdrawal page", () => ledgerOf(env).reportMany(rows)),
      payMany: (rows) => relayOperation("pay withdrawal page", () => ledgerOf(env).payMany(rows)),
    },
    shard: {
      ...shardWithdrawalPorts(
        reader,
        frontierReceiptBindings(
          reader,
          () => ({ rpcUrl: env.L2_RPC_URL, address: ledgerAddress(env.ENVIRONMENT) }),
          env.IDENTITY,
          shard.url,
        ),
      ),
    },
  };
};
const ledgerCredentialsOf = (env: RelayEnv) => ({
  rpcUrl: env.L2_RPC_URL,
  ...ledgerContractOf(env.ENVIRONMENT),
  accountAddress: env.LEDGER_OPERATOR_ADDRESS,
  privateKey: env.LEDGER_OPERATOR_PRIVATE_KEY,
});

const isFresh = (at: number) => Date.now() - at <= RELAY_FRESH_SECONDS * 1000;
const DEVICE_SEEN_AT = "deviceSeenAt";
const DEVICE_CHANGE_FAILED_AT = "deviceChangeFailedAt";

const secretsOf = (env: RelayEnv) => [
  env.SHARD_LEDGER_OPERATOR_PRIVATE_KEY,
  env.LEDGER_OPERATOR_PRIVATE_KEY,
  env.COSIGNER_TOKEN,
  env.OPERATOR_TOKEN,
];

const raceLedgerOf = (env: RelayEnv) => ({
  rpcUrl: env.L2_RPC_URL,
  rewardsAddress: ledgerOrNull(() => valuePlaneAddress("raceRewards", env.ENVIRONMENT)),
  accountAddress: env.LEDGER_OPERATOR_ADDRESS,
  privateKey: env.LEDGER_OPERATOR_PRIVATE_KEY,
  unfundedIsFault: env.ENVIRONMENT === "production",
});

const chestPortsOf = (env: RelayEnv, permit: LedgerPermit) => ({
  ...chestLedgerReads({ rpcUrl: env.L2_RPC_URL, ...ledgerContractOf(env.ENVIRONMENT) }),
  finish: (tokenId: string) => permit(finishChestOnLedger(ledgerCredentialsOf(env), tokenId)),
});

const relayOf = (env: RelayEnv, chainId: string) =>
  env.RELAY.get(env.RELAY.idFromName(`0x${BigInt(chainId).toString(16)}`));
const ledgerOf = (env: RelayEnv) =>
  env.RELAY.get(
    env.RELAY.idFromName(
      ledgerStateName(
        "ledger",
        ledgerOrNull(() => ledgerAddress(env.ENVIRONMENT)),
      ),
    ),
  );
const heldOf = async (env: RelayEnv) => {
  const official = await officialChain(env.IDENTITY);
  return official ? relayOf(env, official.chainId).shardHeld() : [];
};
const healthOf = async (env: RelayEnv) => {
  const ledger = await ledgerOf(env).ledgerHealth();
  const official = await officialChain(env.IDENTITY);
  const shard = official
    ? { chainId: official.chainId, ...(await relayOf(env, official.chainId).shardHealth()) }
    : null;
  return {
    ...ledger,
    success: ledger.success && (shard?.success ?? true),
    waiting: [...ledger.waiting, ...(shard?.waiting ?? [])],
    shard,
    held: await heldOf(env),
  };
};
/** Diagnostics expose reasons only; the monitor independently verifies contract evidence. */
export class RelayDiagnostics extends WorkerEntrypoint<RelayEnv> {
  override fetch() {
    return new Response(null, { status: 404 });
  }
  held() {
    return heldOf(this.env);
  }
  /** The monitor's operator reset follows an admin's void of a report: the held honest claims are asked about now. */
  async recoverHeld() {
    const official = await officialChain(this.env.IDENTITY);
    if (official) await relayOf(this.env, official.chainId).requestReconcile();
  }
}
export class ValueOperator extends WorkerEntrypoint<RelayEnv> {
  override fetch() {
    return new Response(null, { status: 404 });
  }
  creditFragments(credit: unknown) {
    return operateRelay(this.env, FriendCredit, "invalid_fragment_credit", credit, (relay, valid) =>
      relay.creditFragments(valid),
    );
  }
  carryGlory(carry: unknown) {
    return operateRelay(this.env, GloryCarry, "invalid_glory_carry", carry, (relay, valid) => relay.carryGlory(valid));
  }
  grantSkin(grant: unknown) {
    return operateRelay(this.env, SkinGrant, "invalid_skin_grant", grant, (relay, valid) => relay.grantSkin(valid));
  }
  creditPack(credit: unknown) {
    return operateRelay(this.env, PackCredit, "invalid_pack_credit", credit, (relay, valid) => relay.creditPack(valid));
  }
  grantDirectSeal(grant: unknown) {
    return operateRelay(this.env, DirectSealGrant, "invalid_direct_seal", grant, (relay, valid) =>
      relay.grantDirectSeal(valid),
    );
  }
  joinDevice(join: unknown) {
    return operateRelay(this.env, DeviceJoin, "invalid_device_join", join, (relay, valid) => relay.joinDevice(valid));
  }
  takesDevices(chainId: string): Promise<boolean> {
    return relayOf(this.env, chainId).takesDevices();
  }
  removeDevice(removal: unknown) {
    return operateRelay(this.env, DeviceRemoval, "invalid_device_removal", removal, (relay, valid) =>
      relay.removeDevice(valid),
    );
  }
  grantStarknetWallet(grant: unknown) {
    return operateRelay(this.env, StarknetWalletGrant, "invalid_fragment_credit", grant, (relay, valid) =>
      relay.grantStarknetWallet(valid),
    );
  }
}
type OperatorAnswer = { entry: unknown } | { error: { status: number; code: string } };
const answered = async <T>(operate: () => Promise<T>) => {
  try {
    return { entry: await operate() };
  } catch (error) {
    return {
      error:
        error instanceof PlayerRequestError
          ? { status: error.status, code: error.code }
          : { status: 503, code: "value_service_unavailable" },
    };
  }
};
const operateRelay = async <A extends { chainId: string }>(
  env: RelayEnv,
  schema: Schema.Decoder<A>,
  invalid: string,
  input: unknown,
  operate: (relay: ReturnType<typeof relayOf>, valid: A) => Promise<OperatorAnswer>,
): Promise<OperatorAnswer> => {
  const valid = Schema.decodeUnknownOption(schema, { onExcessProperty: "error" })(input);
  if (Option.isNone(valid)) return { error: { status: 400, code: invalid } };
  try {
    return await operate(relayOf(env, valid.value.chainId), valid.value);
  } catch {
    return { error: { status: 503, code: "value_service_unavailable" } };
  }
};
export class ValueLaunch extends WorkerEntrypoint<RelayEnv> {
  override fetch() {
    return new Response(null, { status: 404 });
  }
  refundSlot(key: LedgerSlotKey) {
    return ledgerOf(this.env).refundSlot(key);
  }
}
export default {
  async fetch(request: Request, raw: RelayEnv): Promise<Response> {
    const env = { ...raw, ...decodeRelaySettings(raw) };
    if (new URL(request.url).pathname === "/api/value/operator/reset" && request.method === "POST") {
      if (!(await presentsOperatorToken(request, env.OPERATOR_TOKEN)))
        return Response.json({ error: "unauthorized" }, { status: 401 });
      const body = (await request.json().catch(() => null)) as {
        chainId?: unknown;
        row?: unknown;
        reason?: unknown;
      } | null;
      if (
        !body ||
        typeof body.chainId !== "string" ||
        !/^0x[0-9a-f]+$/i.test(body.chainId) ||
        typeof body.row !== "string" ||
        !body.row ||
        typeof body.reason !== "string" ||
        !body.reason.trim() ||
        body.reason.length > 500 ||
        Object.keys(body).sort().join() !== "chainId,reason,row"
      )
        return Response.json({ error: "reset_row_and_reason_required" }, { status: 400 });
      try {
        const reset = await relayOf(env, body.chainId as string).reset(body.chainId as string, body.row, body.reason);
        await relayOf(env, body.chainId as string).requestReconcile();
        return Response.json(reset);
      } catch {
        return Response.json({ error: "fault_row_mismatch_or_unavailable" }, { status: 409 });
      }
    }

    if (new URL(request.url).pathname === "/api/value/race-receipt" && request.method === "GET")
      return raceReceiptResponse(new URL(request.url).searchParams, env);
    if (new URL(request.url).pathname === "/api/value/chests/finish" && request.method === "POST")
      return finishChestResponse(request, env);

    if (new URL(request.url).pathname === "/api/value/realm-entry" && request.method === "POST") {
      const chainId = new URL(request.url).searchParams.get("chainId");
      if (!chainId || !/^0x[0-9a-f]+$/i.test(chainId))
        return Response.json({ error: "shard_chain_required" }, { status: 400 });
      return handleRealmEntryRequest(request, {
        chainId,
        origin: env.BASE_URL,
        authenticate: (cookie) => env.IDENTITY.authenticate(cookie),
        accountForRealmsId: (id) => env.IDENTITY.accountForRealmsId(id),
        register: async (claim) => {
          const result = await relayOf(env, claim.chainId).realmEntry(claim);
          if (result.error) throw new PlayerRequestError(result.error.status, result.error.code);
          return result.entry;
        },
      });
    }
    if (new URL(request.url).pathname === "/api/value/held-realms" && request.method === "POST")
      return handleHeldRealmsRequest(request, {
        origin: env.BASE_URL,
        authenticate: (cookie) => env.IDENTITY.authenticate(cookie),
        accountForRealmsId: (id) => env.IDENTITY.accountForRealmsId(id),
        identity: env.IDENTITY,
      });
    if (new URL(request.url).pathname !== "/api/value/health" || request.method !== "GET")
      return new Response(null, { status: 404 });
    const health = await healthOf(env);
    return Response.json(health, { status: health.success ? 200 : 503, headers: { "cache-control": "no-store" } });
  },
  async scheduled(controller: ScheduledController, raw: RelayEnv): Promise<void> {
    const env = { ...raw, ...decodeRelaySettings(raw) };
    const hourly = isLedgerReadTick(controller.scheduledTime);
    try {
      await ledgerOf(env).ledgerTickIfDue(hourly);
    } catch {
      console.error("ledger_tick_unavailable");
    }
    const official = await officialChain(env.IDENTITY);
    if (official) await relayOf(env, official.chainId).tick(official.chainId, hourly);
  },
};

/**
 * POST /api/value/chests/finish?tokenId=N, from a signed-in player's page on our origin: the relay sends open_finish
 * only for a requested chest whose draw is readable, once. The answer is the chest's state: drawing with its blocks
 * left, or finished.
 */
const finishChestResponse = async (request: Request, env: RelayEnv) => {
  if (request.headers.get("origin") !== new URL(env.BASE_URL).origin)
    return Response.json({ error: "invalid_origin" }, { status: 403 });
  if (!(await env.IDENTITY.authenticate(request.headers.get("cookie") ?? "")))
    return Response.json({ error: "unauthenticated" }, { status: 401 });
  const tokenId = new URL(request.url).searchParams.get("tokenId");
  if (!tokenId || !/^[0-9]{1,78}$/.test(tokenId) || BigInt(tokenId) >= 2n ** 256n)
    return Response.json({ error: "chest_token_required" }, { status: 400 });
  try {
    return Response.json(await ledgerOf(env).finishChest(tokenId), { headers: { "cache-control": "no-store" } });
  } catch {
    console.error("chest_finish_unavailable", { tokenId });
    return Response.json({ error: "chest_finish_unavailable" }, { status: 503 });
  }
};

const raceReceiptResponse = async (query: URLSearchParams, env: RelayEnv) => {
  const chain = query.get("chainId");
  const game = Number(query.get("gameId"));
  if (!chain || !/^0x[0-9a-f]+$/i.test(chain) || !Number.isSafeInteger(game) || game <= 0)
    return Response.json({ error: "invalid_race" }, { status: 400 });
  const receipt = await ledgerOf(env).raceReceipt(chain, game);
  if (!receipt) return Response.json({ error: "race_not_closed" }, { status: 404 });
  return Response.json(receipt, { headers: { "cache-control": "no-store" } });
};

const relayEffect = <A, E>(operation: string, make: () => Effect.Effect<A, E>) =>
  relayOperation(operation, () => Effect.runPromise(make()));
