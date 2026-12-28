export { encodeNativeCommand } from "./native-command";
export type { NativeCommand, NativeCommandPayloads } from "./native-command";
export { batchRemaining, gameplayRejection } from "./native-receipt";
export type { GameplayRejection } from "./native-receipt";
import * as SystemProps from "@bibliothecadao/types";
import EventEmitter from "eventemitter3";
import type { Abi } from "starknet";
import {
  Account,
  AccountInterface,
  AllowArray,
  BigNumberish,
  Call,
  GetTransactionReceiptResponse,
  RpcProvider,
} from "starknet";
import { classifyTransactionError, extractErrorMessage, TransactionFailure } from "./classify-transaction-error";
import { encodeNativeCommand, type NativeCommand } from "./native-command";
import { SHARD_RPC_DEADLINE_MS } from "./play-refusal";
import { ACTION_CHECKING_AFTER_MS, TransactionNotSentError } from "./transaction-not-sent";
import { revertLine } from "./revert-line";
import {
  TransactionFailedPayload,
  TransactionFailureStage,
  TransactionLifecycleMeta,
  TransactionProviderState,
  TransactionRetrySafety,
  TransactionStreamWaiter,
  TransactionSubmitFailureKind,
  TransactionType,
} from "./types";
/** Sends one game command as the signer's own transaction; resolves with its hash as soon as the send returns. */
export type NativeSubmission = (signer: AccountInterface, calls: AllowArray<Call>) => Promise<SubmittedTransaction>;
/**
 * A sent command. A submission that reconciles its sends adds its block, which rejects only on proof the command
 * was never sent.
 */
type SubmittedTransaction = {
  transaction_hash: string;
  inBlock?: Promise<void>;
};

const fetchWithinDeadline: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(SHARD_RPC_DEADLINE_MS) });

/**
 * A shard's RPC. Its node reads the JSON-RPC body whatever type the request declares, and a `text/plain` POST is a CORS
 * simple request: the browser sends it without the preflight a JSON one waits for on each new connection.
 */
export const createShardRpcProvider = (nodeUrl?: string): RpcProvider =>
  new RpcProvider({ nodeUrl, headers: { "Content-Type": "text/plain" }, baseFetch: fetchWithinDeadline });

export {
  classifyTransactionError,
  extractErrorMessage,
  formatErrorForConsole,
  TransactionFailure,
} from "./classify-transaction-error";
export type { ClassifiedTransactionError } from "./classify-transaction-error";
export { PLAY_REFUSALS, playRefusalReasonOf, PLAYS_IN_FLIGHT, type PlayRefusalReason } from "./play-refusal";
export { ACTION_CHECKING_AFTER_MS, TransactionNotSentError } from "./transaction-not-sent";
export { contractReasonOf, isStaleReleaseRevert, revertLine } from "./revert-line";
export { TransactionType } from "./types";
export type {
  TransactionFailedPayload,
  TransactionFailureStage,
  TransactionLifecycleMeta,
  TransactionProviderState,
  TransactionRetrySafety,
  TransactionStreamWaiter,
  TransactionSubmitFailureKind,
} from "./types";

const classifySubmitFailure = (
  error: unknown,
): {
  failureKind: TransactionSubmitFailureKind;
  providerState: TransactionProviderState;
  hasTxHash: boolean;
  retrySafety: TransactionRetrySafety;
} => {
  if (classifyTransactionError(error).kind === "connection_destroyed") {
    return {
      failureKind: "provider_connection_destroyed",
      providerState: "destroyed",
      hasTxHash: false,
      retrySafety: "safe_after_reconnect",
    };
  }

  return {
    failureKind: "submit_failed",
    providerState: "unknown",
    hasTxHash: false,
    retrySafety: "unknown",
  };
};

type TransactionFailureError = Error & {
  transactionFailureStage?: TransactionFailureStage;
  /** Raw receipt revert reason, verbatim, attached on the revert path. */
  rawRevertReason?: string;
};

/**
 * Structured error context for a TransactionFailedPayload: the original error
 * and the raw revert reason when the error came off a reverted receipt.
 */
const buildFailureDiagnostics = (
  error: unknown,
): Pick<TransactionFailedPayload, "error" | "revertReason" | "failureKind" | "transactionHash"> => {
  const revertReason = error instanceof Error ? (error as TransactionFailureError).rawRevertReason : undefined;
  return {
    error,
    ...(revertReason !== undefined ? { revertReason } : {}),
    // An explicit refusal carries the attempted hash so the pending row can settle immediately.
    ...(error instanceof TransactionNotSentError
      ? { failureKind: "not_sent" as const, transactionHash: error.transactionHash }
      : {}),
  };
};

const attachTransactionFailureStage = (
  error: unknown,
  stage: TransactionFailureStage,
  fallbackMessage = "Unknown error",
): TransactionFailureError => {
  const stagedError: TransactionFailureError =
    error instanceof TransactionNotSentError || error instanceof TransactionFailure
      ? error
      : new TransactionFailure({
          classification: classifyTransactionError(error),
          message: extractErrorMessage(error, fallbackMessage),
          cause: error,
        });
  if (error instanceof Error && (error as TransactionFailureError).rawRevertReason !== undefined)
    stagedError.rawRevertReason = (error as TransactionFailureError).rawRevertReason;
  stagedError.transactionFailureStage = stage;
  return stagedError;
};

const resolveTransactionFailureStage = (error: unknown, fallback: TransactionFailureStage): TransactionFailureStage => {
  const stagedError = error as TransactionFailureError | undefined;
  if (error instanceof Error && typeof stagedError?.transactionFailureStage === "string") {
    return stagedError.transactionFailureStage ?? fallback;
  }

  return fallback;
};

/** The shard contracts a provider submits to. */
export interface ProviderContracts {
  world: string;
  bridge?: string;
}

export class EternumProvider extends EventEmitter {
  readonly contracts: ProviderContracts;
  readonly provider: RpcProvider;
  private nativeSubmission?: NativeSubmission;
  private commandAbi?: Abi;
  private transactionStreamWaiter?: TransactionStreamWaiter;
  private transactionStreamSubmitObserver?: (transactionHash: string) => void;
  /** Active game within the persistent world. */
  private readonly gameId: number;

  /**
   * Create a new EternumProvider instance
   *
   * @param contracts - The shard's command entrypoint and bridge addresses
   * @param url - Optional RPC URL
   * @param scope - Game scope
   */
  constructor(
    contracts: ProviderContracts,
    url?: string,
    scope?: {
      gameId?: number;
      transactionStreamWaiter?: TransactionStreamWaiter;
    },
  ) {
    super();
    this.contracts = contracts;
    this.provider = createShardRpcProvider(url);
    this.gameId = scope?.gameId ?? 0;
    this.transactionStreamWaiter = scope?.transactionStreamWaiter;
  }

  public setNativeSubmission(submit: NativeSubmission, abi: Abi): void {
    this.nativeSubmission = submit;
    this.commandAbi = abi;
  }

  public submitCommand(
    signer: AccountInterface,
    command: NativeCommand,
    transactionType: TransactionType,
  ): Promise<GetTransactionReceiptResponse> {
    if (!this.commandAbi) throw new Error("Native command ABI is not configured");
    // Signed and sent in the caller's task: a timer here would let a whole render frame run before the send.
    return this.executeAndCheckTransaction(
      signer,
      {
        contractAddress: this.contracts.world,
        entrypoint: command.kind,
        calldata: [String(this.gameId), ...encodeNativeCommand(this.commandAbi, command)],
      },
      transactionType,
    );
  }

  public setTransactionStreamWaiter(
    waiter: TransactionStreamWaiter | undefined,
    submitObserver?: (transactionHash: string) => void,
  ): void {
    this.transactionStreamWaiter = waiter;
    this.transactionStreamSubmitObserver = submitObserver;
  }

  private normalizeAddress(address: BigNumberish | undefined | null): string | undefined {
    if (address === undefined || address === null) {
      return undefined;
    }

    try {
      return `0x${BigInt(address).toString(16)}`;
    } catch {
      return String(address).toLowerCase();
    }
  }

  private getTransactionCalls(transactionDetails: AllowArray<Call>): Call[] {
    return Array.isArray(transactionDetails) ? transactionDetails : [transactionDetails];
  }

  private getExploreTransactionExplorerId(calls: AllowArray<Call>): string | undefined {
    const call = this.getTransactionCalls(calls).find(
      ({ entrypoint }) => entrypoint === "Explore" || entrypoint === "Move",
    );
    return Array.isArray(call?.calldata) ? this.normalizeAddress(String(call.calldata[2])) : undefined;
  }

  /** Every command is the player's own signed invoke of the shard's play entry; there is no other way to submit. */
  private async submitTransaction(
    signer: Account | AccountInterface,
    transactionDetails: AllowArray<Call>,
  ): Promise<SubmittedTransaction> {
    if (!this.nativeSubmission) throw new Error("Native submission is not configured");
    return this.nativeSubmission(signer, transactionDetails);
  }

  private getSignerAddress(signer: Account | AccountInterface): string | undefined {
    const address = (signer as { address?: unknown }).address;
    return typeof address === "string" && address.length > 0 ? address : undefined;
  }

  private getTransactionEntrypoints(transactionDetails: AllowArray<Call>): string[] {
    const details = Array.isArray(transactionDetails) ? transactionDetails : [transactionDetails];
    return details.map((detail) => detail.entrypoint).filter((entrypoint): entrypoint is string => Boolean(entrypoint));
  }

  private getTransactionContractAddresses(transactionDetails: AllowArray<Call>): string[] {
    const details = Array.isArray(transactionDetails) ? transactionDetails : [transactionDetails];
    return Array.from(
      new Set(details.map((detail) => detail.contractAddress).filter((address): address is string => Boolean(address))),
    );
  }

  private buildTransactionLifecycleMeta(
    transactionDetails: AllowArray<Call>,
    meta: Pick<TransactionLifecycleMeta, "type" | "transactionHash" | "signerAddress" | "transactionCount">,
  ): TransactionLifecycleMeta {
    const entrypoints = this.getTransactionEntrypoints(transactionDetails);
    const contractAddresses = this.getTransactionContractAddresses(transactionDetails);

    return {
      ...meta,
      ...(entrypoints.length > 0 ? { entrypoints } : {}),
      ...(contractAddresses.length > 0 ? { contractAddresses } : {}),
    };
  }

  private emitTransactionFailure(payload: TransactionFailedPayload): void {
    this.emit("transactionFailed", payload);
  }

  private emitTransactionSubmitted(transactionHash: string, transactionMeta: TransactionLifecycleMeta): void {
    this.transactionStreamSubmitObserver?.(transactionHash);
    this.emit("transactionSubmitted", {
      transactionHash,
      ...transactionMeta,
    });
  }

  private emitTransactionPending(transactionHash: string, transactionMeta: TransactionLifecycleMeta): void {
    this.emit("transactionPending", {
      transactionHash,
      ...transactionMeta,
    });
  }

  /**
   * Sends a command and resolves with its hash once the send returns; its outcome arrives as transactionComplete or
   * transactionFailed.
   */
  private async executeAndCheckTransaction(
    signer: Account | AccountInterface,
    rawTransactionDetails: AllowArray<Call>,
    txType: TransactionType,
  ): Promise<GetTransactionReceiptResponse> {
    const transactionDetails = rawTransactionDetails;

    const isMultipleTransactions = Array.isArray(transactionDetails);

    const transactionMeta = this.buildTransactionLifecycleMeta(transactionDetails, {
      type: txType,
      signerAddress: this.getSignerAddress(signer),
      ...(isMultipleTransactions ? { transactionCount: transactionDetails.length } : {}),
    });

    let tx: SubmittedTransaction;
    // Admission to visible: from sending the invoke to the stream reporting its outcome with its facts applied.
    let submitStartedAt = 0;
    try {
      if (txType === TransactionType.EXPLORE) {
        this.emit("transactionProgress", {
          stage: "explore_sign_send_started",
          type: txType,
          explorerId: this.getExploreTransactionExplorerId(transactionDetails),
          signerAddress: transactionMeta.signerAddress,
        });
      }
      submitStartedAt = Date.now();
      tx = await this.submitTransaction(signer, transactionDetails);
    } catch (cause) {
      const error = attachTransactionFailureStage(cause, "submit");
      const message = extractErrorMessage(error);
      const submitFailure = classifySubmitFailure(error);
      this.emitTransactionFailure({
        ...transactionMeta,
        message: `Transaction failed to submit: ${message}`,
        stage: "submit",
        ...submitFailure,
        ...buildFailureDiagnostics(error),
      });
      throw error;
    }

    // Emit immediately so UI can show pending state
    this.emitTransactionSubmitted(tx.transaction_hash, transactionMeta);

    const transactionMetaWithHash = {
      ...transactionMeta,
      transactionHash: tx.transaction_hash,
    };
    if (!this.transactionStreamWaiter) {
      this.emitTransactionPending(tx.transaction_hash, transactionMeta);
      return {
        statusReceipt: "PENDING",
        transaction_hash: tx.transaction_hash,
      } as unknown as GetTransactionReceiptResponse;
    }
    const streamReceipt = this.waitForTransactionWithCheckInternal(tx.transaction_hash, tx.inBlock, submitStartedAt);
    // The checking timer labels uncertainty only; it cannot establish inclusion or free the next command.
    const checking = setTimeout(
      () => {
        this.emit("transactionChecking", transactionMetaWithHash);
      },
      Math.max(0, submitStartedAt + ACTION_CHECKING_AFTER_MS - Date.now()),
    );
    void streamReceipt.catch(() => undefined).finally(() => clearTimeout(checking));
    this.emitTransactionPending(tx.transaction_hash, transactionMeta);
    void streamReceipt
      .then((receipt) => {
        this.emit("transactionComplete", {
          details: receipt,
          admissionToVisibleMs: Date.now() - submitStartedAt,
          ...transactionMeta,
        });
      })
      .catch((error) => {
        console.error(`Error waiting for transaction ${tx.transaction_hash}`, error);
        this.emitTransactionFailure({
          ...transactionMetaWithHash,
          message: extractErrorMessage(error),
          stage: resolveTransactionFailureStage(error, "background_confirmation"),
          ...buildFailureDiagnostics(error),
        });
      });

    return {
      statusReceipt: "PENDING",
      transaction_hash: tx.transaction_hash,
    } as unknown as GetTransactionReceiptResponse;
  }

  private async waitForTransactionWithCheckInternal(
    transactionHash: string,
    inBlock?: Promise<void>,
    startedAt?: number,
  ): Promise<GetTransactionReceiptResponse> {
    if (!this.transactionStreamWaiter) {
      return {
        statusReceipt: "PENDING",
        transaction_hash: transactionHash,
      } as unknown as GetTransactionReceiptResponse;
    }

    const transaction = await this.transactionStreamWaiter(transactionHash, inBlock, startedAt).catch((error) => {
      throw attachTransactionFailureStage(error, "confirmation");
    });

    // Reverted before the roll (the shard's checks) or refused by the game (rolled back, reason recorded): either way
    // nothing applied, and the player reads the reason.
    if (transaction.status === "REVERTED" || transaction.status === "REJECTED") {
      const rawRevertReason = transaction.revertReason;
      const message = `Transaction failed with reason: ${revertLine(rawRevertReason)}`;
      const revertError = attachTransactionFailureStage(new Error(message), "revert", message);
      if (rawRevertReason !== undefined) {
        revertError.rawRevertReason = rawRevertReason;
      }
      throw revertError;
    }

    return {
      block_number: transaction.block,
      finality_status: transaction.status,
      statusReceipt: transaction.status,
      transaction_hash: transactionHash,
    } as GetTransactionReceiptResponse;
  }

  public async enter_depth(props: SystemProps.SystemSigner & { explorerId: number; depth: number }) {
    return this.submitCommand(
      props.signer,
      { kind: "EnterDepth", value: { explorer_id: props.explorerId, depth: props.depth } },
      TransactionType.ENTER_DEPTH,
    );
  }

  public async research(props: SystemProps.SystemSigner & { structureId: number; row: number; troop: number }) {
    return this.submitCommand(
      props.signer,
      {
        kind: "Research",
        value: { structure_id: props.structureId, row: props.row, troop: props.troop },
      },
      TransactionType.RESEARCH,
    );
  }

  public async choose_oath(
    props: SystemProps.SystemSigner & {
      explorerId: number;
      expectedPick: number;
      oath: number | null;
      replace: number | null;
    },
  ) {
    return this.submitCommand(
      props.signer,
      {
        kind: "ChooseOath",
        value: {
          explorer_id: props.explorerId,
          expected_pick: props.expectedPick,
          oath: props.oath === null ? { kind: "None", value: undefined } : { kind: "Some", value: props.oath },
          replace: props.replace === null ? { kind: "None", value: undefined } : { kind: "Some", value: props.replace },
        },
      },
      TransactionType.CHOOSE_OATH,
    );
  }

  public async buy_item(
    props: SystemProps.SystemSigner & { itemKind: "StaminaRefill" | "OathReroll" | "FillRelics"; quantity: number },
  ) {
    return this.submitCommand(
      props.signer,
      {
        kind: "BuyItem",
        value: { item_kind: { kind: props.itemKind, value: undefined }, quantity: props.quantity },
      },
      TransactionType.BUY_ITEM,
    );
  }

  public async use_item(
    props: SystemProps.SystemSigner & {
      itemKind: "StaminaRefill" | "FillRelics";
      explorerId: number;
    },
  ) {
    return this.submitCommand(
      props.signer,
      {
        kind: "UseItem",
        value: {
          item_kind: { kind: props.itemKind, value: undefined },
          explorer_id: props.explorerId,
        },
      },
      TransactionType.USE_ITEM,
    );
  }

  public async buy_seal(props: SystemProps.SystemSigner) {
    return this.submitCommand(props.signer, { kind: "BuySeal", value: undefined }, TransactionType.BUY_SEAL);
  }

  public async enter_match(props: SystemProps.SystemSigner) {
    return this.submitCommand(props.signer, { kind: "EnterMatch", value: undefined }, TransactionType.ENTER_MATCH);
  }

  public async buy_gift_seal(props: SystemProps.SystemSigner) {
    return this.submitCommand(props.signer, { kind: "BuyGiftSeal", value: undefined }, TransactionType.BUY_GIFT_SEAL);
  }

  public async reroll_oath(
    props: SystemProps.SystemSigner & { explorerId: number; expectedPick: number; index: number },
  ) {
    return this.submitCommand(
      props.signer,
      {
        kind: "RerollOath",
        value: { explorer_id: props.explorerId, expected_pick: props.expectedPick, index: props.index },
      },
      TransactionType.REROLL_OATH,
    );
  }

  public async claim_daily_quest(props: SystemProps.SystemSigner & { home: number; day: number }) {
    return this.submitCommand(
      props.signer,
      { kind: "ClaimDailyQuest", value: { home: props.home, day: props.day } },
      TransactionType.CLAIM_DAILY_QUEST,
    );
  }

  public async settle_season(props: SystemProps.SystemSigner & { selectedRealm?: number; order?: number }) {
    return this.submitCommand(
      props.signer,
      {
        kind: "SettleSeason",
        value: {
          order: props.order === undefined ? { kind: "None", value: undefined } : { kind: "Some", value: props.order },
          selected_realm:
            props.selectedRealm === undefined
              ? { kind: "None", value: undefined }
              : { kind: "Some", value: props.selectedRealm },
        },
      },
      TransactionType.SETTLE,
    );
  }

  public async upgrade_realm(props: SystemProps.UpgradeRealmProps) {
    return this.submitCommand(
      props.signer,
      { kind: "LevelUp", value: props.realm_entity_id },
      TransactionType.LEVEL_UP,
    );
  }

  public async arrivals_offload(props: SystemProps.ArrivalsOffloadProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "OffloadArrival",
        value: { entity_id: props.structureId, day: props.day, slot: props.slot, resource_count: props.resource_count },
      },
      TransactionType.ARRIVALS_OFFLOAD,
    );
  }

  public async set_realm_skin(props: SystemProps.SetRealmSkinProps) {
    return this.submitCommand(
      props.signer,
      { kind: "SetRealmSkin", value: { entity_id: props.entity_id, family: props.family } },
      TransactionType.SET_REALM_SKIN,
    );
  }

  public async house_pet(props: SystemProps.HousePetProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "HousePet",
        value: {
          structure_id: props.entity_id,
          pet_id: props.pet_id,
          pasture:
            props.pasture === null
              ? { kind: "None", value: undefined }
              : { kind: "Some", value: { alt: false, x: props.pasture.col, y: props.pasture.row } },
        },
      },
      TransactionType.HOUSE_PET,
    );
  }

  public async catch_fish(props: SystemProps.CatchFishProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "CatchFish",
        value: {
          structure_id: props.entity_id,
          pond: { alt: false, x: props.pond.col, y: props.pond.row },
        },
      },
      TransactionType.CATCH_FISH,
    );
  }

  public async keep_fish(props: SystemProps.KeepFishProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "KeepFish",
        value: {
          structure_id: props.entity_id,
          pond: { alt: false, x: props.pond.col, y: props.pond.row },
          room: props.room,
        },
      },
      TransactionType.KEEP_FISH,
    );
  }

  public async create_building(props: SystemProps.CreateBuildingProps): Promise<GetTransactionReceiptResponse> {
    return this.submitCommand(
      props.signer,
      {
        kind: "CreateBuilding",
        value: {
          structure_id: props.entity_id,
          directions: props.directions,
          category: props.building_category,
          use_simple: true,
          facing: props.facing,
        },
      },
      TransactionType.CREATE_BUILDING,
    );
  }

  public async place_buildings(props: SystemProps.PlaceBuildingsProps): Promise<GetTransactionReceiptResponse> {
    return this.submitCommand(
      props.signer,
      {
        kind: "PlaceBuildings",
        value: { structure_id: props.entity_id, category: props.building_category, places: props.places },
      },
      TransactionType.PLACE_BUILDINGS,
    );
  }

  public async raise_building(props: SystemProps.RaiseBuildingProps): Promise<GetTransactionReceiptResponse> {
    return this.submitCommand(
      props.signer,
      { kind: "RaiseBuilding", value: { structure_id: props.entity_id, coord: props.building_coord } },
      TransactionType.RAISE_BUILDING,
    );
  }

  public async settle_camp(props: SystemProps.SettleCampProps): Promise<GetTransactionReceiptResponse> {
    return this.submitCommand(
      props.signer,
      { kind: "SettleCamp", value: { structure_id: props.structure_id } },
      TransactionType.SETTLE_CAMP,
    );
  }

  public async count_points(props: SystemProps.SystemSigner): Promise<GetTransactionReceiptResponse> {
    return this.submitCommand(props.signer, { kind: "CountPoints", value: undefined }, TransactionType.COUNT_POINTS);
  }

  public async guard_add(props: SystemProps.GuardAddProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "ManageTroops",
        value: {
          kind: "RecruitGuard",
          value: {
            guard: { structure_id: props.for_structure_id, slot: props.slot },
            category: unitVariant(props.category, SystemProps.TROOP_TYPES),
            tier: unitVariant(props.tier, ["T1", "T2", "T3"] as const),
            amount: props.amount,
          },
        },
      },
      TransactionType.GUARD_ADD,
    );
  }

  public async guard_delete(props: SystemProps.GuardDeleteProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "ManageTroops",
        value: { kind: "RemoveGuard", value: { structure_id: props.for_structure_id, slot: props.slot } },
      },
      TransactionType.GUARD_DELETE,
    );
  }

  public async explorer_create(props: SystemProps.ExplorerCreateProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "CreateExplorer",
        value: {
          structure_id: props.for_structure_id,
          slot: props.slot,
          category: props.category,
          tier: props.tier,
          amount: props.amount,
          direction: props.spawn_direction,
        },
      },
      TransactionType.EXPLORER_CREATE,
    );
  }

  public async explorer_add(props: SystemProps.ExplorerAddProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "ManageTroops",
        value: {
          kind: "RecruitExplorer",
          value: {
            explorer_id: props.to_explorer_id,
            amount: props.amount,
            supply_post:
              props.supply_post === undefined
                ? { kind: "None", value: undefined }
                : { kind: "Some", value: props.supply_post },
          },
        },
      },
      TransactionType.EXPLORER_ADD,
    );
  }

  public async explorer_delete(props: SystemProps.ExplorerDeleteProps) {
    return this.submitCommand(
      props.signer,
      { kind: "ManageTroops", value: { kind: "RemoveExplorer", value: props.explorer_id } },
      TransactionType.EXPLORER_DELETE,
    );
  }

  public async explorer_travel(props: SystemProps.ExplorerTravelProps) {
    return this.submitCommand(
      props.signer,
      { kind: "Move", value: { explorer_id: props.explorer_id, directions: props.directions } },
      TransactionType.TRAVEL_HEX,
    );
  }

  public async attack_explorer_vs_explorer(props: SystemProps.AttackExplorerVsExplorerProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "Battle",
        value: {
          attacker_id: props.aggressor_id,
          defender_id: props.defender_id,
          steal_resources: resourceAmounts(props.steal_resources),
        },
      },
      TransactionType.ATTACK_EXPLORER_VS_EXPLORER,
    );
  }

  public async attack_explorer_vs_guard(props: SystemProps.AttackExplorerVsGuardProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "BattleGuard",
        value: {
          attacker_id: props.explorer_id,
          defender_id: props.structure_id,
        },
      },
      TransactionType.ATTACK_EXPLORER_VS_GUARD,
    );
  }

  public async attack_guard_vs_explorer(props: SystemProps.AttackGuardVsExplorerProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "GuardAttack",
        value: {
          guard: { structure_id: props.structure_id, slot: props.structure_guard_slot },
          explorer_id: props.explorer_id,
        },
      },
      TransactionType.ATTACK_GUARD_VS_EXPLORER,
    );
  }

  public async burn_resource_for_resource_production(props: SystemProps.BurnOtherPredefinedResourcesForResourcesProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "BurnResourceForResourceProduction",
        value: {
          structure_id: props.from_entity_id,
          resource_types: props.produced_resource_types,
          amounts: props.production_cycles,
        },
      },
      TransactionType.BURN_RESOURCE_FOR_RESOURCE_PRODUCTION,
    );
  }

  public async interact_site(props: SystemProps.InteractSiteProps) {
    return this.submitCommand(
      props.signer,
      { kind: "InteractSite", value: { explorer_id: props.explorer_id, coord: props.coord } },
      TransactionType.INTERACT_SITE,
    );
  }

  public async apply_relic(props: SystemProps.ApplyRelicProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "ApplyRelic",
        value: {
          entity_id: props.entity_id,
          kind: { kind: props.kind, value: undefined },
          expected_rank: props.expected_rank,
        },
      },
      TransactionType.APPLY_RELIC,
    );
  }

  public async destroy_building(props: SystemProps.DestroyBuildingProps) {
    return this.submitCommand(
      props.signer,
      { kind: "DestroyBuilding", value: { structure_id: props.entity_id, coord: props.building_coord } },
      TransactionType.DESTROY_BUILDING,
    );
  }

  public async troop_troop_adjacent_transfer(props: SystemProps.TroopTroopAdjacentTransferProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "TransferExplorerResources",
        value: {
          from_entity_id: props.from_troop_id,
          to_entity_id: props.to_troop_id,
          resources: resourceAmounts(props.resources),
        },
      },
      TransactionType.TROOP_TROOP_ADJACENT_TRANSFER,
    );
  }

  public async troop_structure_adjacent_transfer(props: SystemProps.TroopStructureAdjacentTransferProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "TransferExplorerResourcesToStructure",
        value: {
          from_entity_id: props.from_explorer_id,
          to_entity_id: props.to_structure_id,
          resources: resourceAmounts(props.resources),
        },
      },
      TransactionType.TROOP_STRUCTURE_ADJACENT_TRANSFER,
    );
  }

  public async explorer_explorer_swap(props: SystemProps.ExplorerExplorerSwapProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "ManageTroops",
        value: {
          kind: "Transfer",
          value: {
            source: { kind: "Explorer", value: props.from_explorer_id },
            target: { kind: "Explorer", value: props.to_explorer_id },
            amount: props.count,
            expected_source_ends: props.expected_source_ends,
            expected_target_empty: props.expected_target_empty,
            expected_loadout: props.expected_loadout,
          },
        },
      },
      TransactionType.EXPLORER_EXPLORER_SWAP,
    );
  }

  public async explorer_guard_swap(props: SystemProps.ExplorerGuardSwapProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "ManageTroops",
        value: {
          kind: "Transfer",
          value: {
            source: { kind: "Explorer", value: props.from_explorer_id },
            target: { kind: "Guard", value: { structure_id: props.to_structure_id, slot: props.to_guard_slot } },
            amount: props.count,
            expected_source_ends: props.expected_source_ends,
            expected_target_empty: props.expected_target_empty,
            expected_loadout: props.expected_loadout,
          },
        },
      },
      TransactionType.EXPLORER_GUARD_SWAP,
    );
  }

  public async guard_explorer_swap(props: SystemProps.GuardExplorerSwapProps) {
    return this.submitCommand(
      props.signer,
      {
        kind: "ManageTroops",
        value: {
          kind: "Transfer",
          value: {
            source: { kind: "Guard", value: { structure_id: props.from_structure_id, slot: props.from_guard_slot } },
            target: { kind: "Explorer", value: props.to_explorer_id },
            amount: props.count,
            expected_source_ends: props.expected_source_ends,
            expected_target_empty: props.expected_target_empty,
            expected_loadout: props.expected_loadout,
          },
        },
      },
      TransactionType.GUARD_EXPLORER_SWAP,
    );
  }

  public async provision_realm(props: SystemProps.UpgradeRealmProps & { upgrade?: boolean }) {
    return this.submitCommand(
      props.signer,
      { kind: props.upgrade ? "ProvisionAndUpgradeRealm" : "ProvisionRealm", value: props.realm_entity_id },
      TransactionType.PROVISION_REALM,
    );
  }

  public async explorer_explore(props: SystemProps.ExplorerExploreProps) {
    if (props.directions.length !== 1) throw new Error("Exploration requires exactly one direction");
    return this.submitCommand(
      props.signer,
      { kind: "Explore", value: { explorer_id: props.explorer_id, direction: props.directions[0] } },
      TransactionType.EXPLORE,
    );
  }

  public async send_resources_multiple(props: SystemProps.SendResourcesMultipleProps) {
    let receipt: GetTransactionReceiptResponse | undefined;
    for (const call of props.calls)
      receipt = await this.submitCommand(
        props.signer,
        {
          kind: "SendResources",
          value: {
            from_entity_id: call.sender_entity_id,
            to_entity_id: call.recipient_entity_id,
            resources: pairedResources(call.resources),
          },
        },
        TransactionType.SEND,
      );
    if (!receipt) throw new Error("Resource transfer requires recipients");
    return receipt;
  }
}

function resourceAmounts(resources: readonly { resourceId: BigNumberish; amount: BigNumberish }[]) {
  return resources.map(({ resourceId, amount }) => ({ resource_type: resourceId, amount }));
}
function pairedResources(resources: readonly BigNumberish[]) {
  if (resources.length % 2 !== 0) throw new Error("Resource transfer requires id/amount pairs");
  return Array.from({ length: resources.length / 2 }, (_, index) => ({
    resource_type: resources[index * 2],
    amount: resources[index * 2 + 1],
  }));
}
function unitVariant<const T extends readonly string[]>(
  value: BigNumberish,
  variants: T,
): { kind: T[number]; value: undefined } {
  const kind = variants[Number(value)];
  if (!kind) throw new Error("Invalid command enum value");
  return { kind, value: undefined };
}
