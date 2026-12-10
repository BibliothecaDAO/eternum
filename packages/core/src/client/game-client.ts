import { nativeModelDefinition } from "./native-models";
import { nativePlay, type NativePlay } from "./native-submission";
import { invalidateGameplayNonce } from "./submit";
import { EternumProvider } from "@bibliothecadao/provider";
import { NativeFactStore } from "./native-fact-store";
import {
  ContractAddress,
  type NativeWorldBindings,
  type SystemCallAuthHandler,
  createSystemCalls,
  type SystemCalls,
} from "@bibliothecadao/types";
import type { AccountInterface } from "starknet";

import { configManager } from "../managers/config-manager";
import {
  disposeActiveGameSyncRuntime,
  GameSyncRuntime,
  getActiveGameSyncRuntime,
  SupersededGameSyncStartError,
} from "../sync/game-sync-runtime";
import type { HeraldGameSyncTransport, HeraldSocket } from "../sync/herald-game-sync-transport";
import type { GameSyncScheduler } from "../sync/scheduler";
import { WorldSpatialProjection } from "../sync/world-spatial-projection";
import { createGameActions, type GameActions } from "./actions";
import { setGameScope } from "./game-scope";
import { createHeraldGameSyncSession, type GameClientObserver } from "./herald-session";
import type { PlayerNameResolver } from "../utils/entities";
import { createGameViews, type GameViews } from "./views";
import { type Shard, type ShardReleaseMismatchError } from "./shard";
import { followGameRelease } from "./game-release";
import { waitForActionOutcome, type ActionOutcome } from "./transaction-outcome";

export interface GameClientSetup {
  store: NativeFactStore;
  network: { provider: EternumProvider };
  systemCalls: SystemCalls;
}

export interface CreateGameClientInput {
  actor?: string;
  /** The compiled world's models, events and command ABI this client reads and sends. */
  bindings: NativeWorldBindings;
  shard: Shard;
  gameId: number;
  authHandler?: SystemCallAuthHandler;
  scheduler: GameSyncScheduler;
  socketFactory?: (url: string) => HeraldSocket;
  observer?: GameClientObserver;
  /** Names players for this client's views: the app's Realms profiles, or a headless client's choice to name no one. */
  playerNames: PlayerNameResolver;
  /**
   * Makes the client's sync runtime. By default the client owns a private one, so several clients of one game live
   * in one process (the active game and its scope stay process-wide); the web app passes installFreshGameSyncRuntime
   * so its scenes find its one client's runtime as the active one.
   */
  createRuntime?: () => GameSyncRuntime;
}

export interface GameClient {
  shard: Shard;
  gameId: number;
  setup: GameClientSetup;
  runtime: GameSyncRuntime;
  projection: WorldSpatialProjection;
  /** The account that signs this client's actions; null until connect(). */
  readonly signer: AccountInterface | null;
  /**
   * The game seen from the connected signer. Before connect() the client is a spectator: views see the game from
   * address zero, which owns nothing (isViewerOwner), so isMine is false everywhere, bandit rows included, and any
   * action that submits throws. Callers wanting another viewer use createGameViews directly.
   */
  readonly views: GameViews;
  readonly actions: GameActions;
  connect(signer: AccountInterface): void;
  /** Back to spectating: the next action throws until a signer connects again. */
  disconnect(): void;
  /**
   * Streams another player's realm, read-only: alongside the connected player's own scope, or alone for a spectator,
   * who watches a realm this way. Null leaves the visit. Connecting a signer leaves any visit, and a visit never
   * changes who signs.
   */
  visit(player: string | null): void;
  /** Reconnect through the same convergent subscribe → snapshot → replay routine used at boot. */
  recover(): Promise<void>;
  /** Receipt outcome and Herald fact barrier; cancelled when this client stops. */
  waitForAction(transactionHash: string): Promise<ActionOutcome>;
  /** Tears down the runtime and its transport, including a subscribe that never resolved. */
  dispose(): void;
}

/** How a client boots a game: the web client's bootstrap and the headless smoke both go through here. */
export async function createGameClient(input: CreateGameClientInput): Promise<GameClient> {
  selectGame(input);
  const setupResult = await bootstrapWorld(input);
  input.observer?.onSetupCompleted?.(setupResult);
  const runtime = (input.createRuntime ?? (() => new GameSyncRuntime()))();
  try {
    const { projection, transport, waitForAction } = await startSync(runtime, setupResult, input);
    applyGameConfig(setupResult);
    return buildGameClient(input, setupResult, runtime, projection, transport, waitForAction);
  } catch (error) {
    // A superseding session owns the runtime now; anything else leaves a half-started client to tear down.
    if (!(error instanceof SupersededGameSyncStartError)) disposeRuntime(runtime);
    throw error;
  }
}

/** setActiveGame disposes the previous game's runtime, so it must run before this game's session starts. */
const selectGame = ({ gameId }: CreateGameClientInput): void => {
  configManager.setActiveGame(gameId);
  setGameScope(gameId);
};

const bootstrapWorld = async ({ shard, gameId, authHandler }: CreateGameClientInput): Promise<GameClientSetup> => {
  const contracts = { world: shard.worldAddress, bridge: shard.contracts.bridge };
  const provider = new EternumProvider(contracts, shard.rpcUrl, { gameId });
  return {
    store: new NativeFactStore(),
    network: { provider },
    systemCalls: createSystemCalls({ provider, authHandler }),
  };
};

const startSync = async (
  runtime: GameSyncRuntime,
  setupResult: GameClientSetup,
  input: CreateGameClientInput,
): Promise<{
  projection: WorldSpatialProjection;
  transport: HeraldGameSyncTransport;
  waitForAction: GameClient["waitForAction"];
}> => {
  let releaseFailure: ShardReleaseMismatchError | undefined;
  const release = followGameRelease(
    setupResult.store,
    { gameId: input.gameId, shard: input.shard, schemaIdentity: input.bindings.schemaIdentity },
    (error) => {
      releaseFailure = error;
      input.observer?.onReleaseUnreadable?.(error);
      disposeRuntime(runtime);
    },
  );
  const session = createHeraldGameSyncSession({
    actor: input.actor,
    baseUrl: input.shard.url,
    chainId: input.shard.chainId,
    entityModels: input.bindings.models.map((model) => model.name),
    eventModels: input.bindings.events.map((event) => event.name),
    modelDefinition: nativeModelDefinition(input.bindings),
    gameId: input.gameId,
    worldAddress: input.shard.worldAddress,
    observer: input.observer,
    scheduler: input.scheduler,
    store: setupResult.store,
    socketFactory: input.socketFactory,
  });
  session.onTransaction = (transaction) => {
    // Herald routes transaction statuses only to their actor, including commands sent by another tab.
    const actor = session.transport.completedActor();
    if (actor && !runtime.isLocalTransaction(transaction.hash)) invalidateGameplayNonce(input.shard.chainId, actor);
    input.observer?.onTransaction?.(transaction);
  };
  // Pending action waits stop with the client, so none outlives it.
  const outcomes = new AbortController();
  session.onDispose = () => {
    release.dispose();
    outcomes.abort(new Error("Game client disposed"));
  };
  runtime.subscribeResynced(() => input.observer?.onResynced?.());
  try {
    await runtime.startSession(session);
    await release.ready();
  } catch (error) {
    throw releaseFailure ?? error;
  }
  // Chain time must be known before the first spatial projection reads it.
  await runtime.waitForConfirmedHead();
  const play = nativePlay(
    {
      bindings: input.bindings,
      release: {
        ready: () =>
          session.transport
            .untilCurrent()
            .then(() => runtime.untilStoreWritten())
            .then(release.ready),
      },
      shard: input.shard,
      stopped: outcomes.signal,
      runtime,
      onSendStage: input.observer?.onSendStage,
    },
    setupResult.store,
    input.gameId,
    input.shard.worldAddress,
  );
  setupResult.network.provider.setNativeSubmission(play.submit, input.bindings.commandAbi);
  const waitForAction = routeActionOutcomes(setupResult, runtime, play, outcomes.signal);
  return {
    projection: installWorldSpatialProjection(runtime, setupResult),
    transport: session.transport,
    waitForAction,
  };
};

/** An action's outcome: the receipt says whether it applied, and an applied one settles once Herald has applied it. */
const routeActionOutcomes = (
  setupResult: GameClientSetup,
  runtime: GameSyncRuntime,
  play: NativePlay,
  stopped: AbortSignal,
): GameClient["waitForAction"] => {
  const { provider } = setupResult.network;
  const outcomeOf = (transactionHash: string, inBlock?: Promise<void>, startedAt?: number) =>
    waitForActionOutcome(
      runtime,
      provider.provider,
      provider.contracts.world,
      transactionHash,
      stopped,
      inBlock,
      startedAt,
    );
  const wait = async (transactionHash: string, inBlock?: Promise<void>, startedAt = Date.now()) => {
    const outcome = await outcomeOf(transactionHash, inBlock, startedAt).catch((error: unknown) => {
      play.resendIfStale(transactionHash, undefined);
      throw error;
    });
    const resent = await play.resendIfStale(transactionHash, outcome);
    return resent ? outcomeOf(resent.transaction_hash, resent.inBlock, startedAt) : outcome;
  };
  provider.setTransactionStreamWaiter(wait, (transactionHash) => runtime.recordSubmittedTransaction(transactionHash));
  return wait;
};

const installWorldSpatialProjection = (
  runtime: GameSyncRuntime,
  setupResult: GameClientSetup,
): WorldSpatialProjection => {
  const projection = new WorldSpatialProjection({
    store: setupResult.store,
  });
  runtime.installWorldSpatialProjection(projection);
  return projection;
};

/** From here on an empty keyed config lookup is a bug, not a sync still in flight. */
const applyGameConfig = (setupResult: GameClientSetup) => {
  configManager.setStore(setupResult.store);
};

const buildGameClient = (
  input: CreateGameClientInput,
  setupResult: GameClientSetup,
  runtime: GameSyncRuntime,
  projection: WorldSpatialProjection,
  transport: HeraldGameSyncTransport,
  waitForAction: GameClient["waitForAction"],
): GameClient => {
  let signer: AccountInterface | null = null;
  let views: GameViews | null = null;
  let actions: GameActions | null = null;
  const client: GameClient = {
    shard: input.shard,
    gameId: input.gameId,
    setup: setupResult,
    runtime,
    projection,
    get signer() {
      return signer;
    },
    get views() {
      return (views ??= createGameViews(client, viewerOf(signer), input.playerNames));
    },
    get actions() {
      return (actions ??= createGameActions(client));
    },
    connect: (next) => {
      transport.selectActor(next.address);
      signer = next;
      views = null;
    },
    disconnect: () => {
      transport.selectActor(undefined);
      signer = null;
      views = null;
    },
    visit: (player) => transport.selectActor(signer?.address, player ?? undefined),
    recover: () => runtime.recover(),
    waitForAction,
    dispose: () => disposeRuntime(runtime),
  };
  return client;
};

/** A spectator views the game as address zero, which owns nothing. */
const viewerOf = (signer: AccountInterface | null): ContractAddress => ContractAddress(signer?.address ?? 0n);

/** The active-runtime pointer must not outlive its runtime; a runtime that was already replaced just stops. */
const disposeRuntime = (runtime: GameSyncRuntime): void => {
  if (getActiveGameSyncRuntime() === runtime) disposeActiveGameSyncRuntime();
  else runtime.dispose();
};
