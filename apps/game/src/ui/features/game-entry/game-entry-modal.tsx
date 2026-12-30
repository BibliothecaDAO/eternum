import { pageNavigation } from "@/utils/page-navigation";
import { isHomeAlreadyFounded, registerHomeSource } from "@/services/realm-entry";
/**
 * The entry into a game, drawn as the doorway (design o5): the account, then the realm founded or prepared, then the
 * hand-off to the game's route, where the doorway carries on while the map boots.
 */

import { words } from "@/ui/design-system/kit/words";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { resolveEntryContextFromLandingSelection } from "@/game-entry/context";
import { createAutoSettleEntryKey, useAutoSettleStore } from "@/hooks/store/use-auto-settle-store";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { useUIStore } from "@/hooks/store/use-ui-store";

import { useGameEntry } from "@/hooks/use-game-entry";
import { useOnline } from "@/hooks/use-online";

import { refusalOf } from "@/game-route.utils";
import { holdTap } from "@/observability/slow-taps";
import { submitGameCommand } from "@/services/game-command";
import { fetchSettlementSnapshot, type SettlementSnapshot } from "@/runtime/world/herald-pre-session-reader";
import { markGameEntryMilestone } from "@/ui/layouts/game-entry-timeline";
import { resultsHref } from "@/shell/season-tab/results-link";
import { type FoundingChoice, RealmFounding } from "@/launcher/founding/realm-founding";
import { useHeldHomes } from "@/launcher/founding/held-homes";
import { AnotherRealm, GateHold } from "@/launcher/gate/gate-hold";
import { toPaddedFeltAddress } from "./player-felt";
import { doorwayView, REFUSAL_LINES } from "./doorway/doorway-view";
import { useEntryStalled } from "./doorway/entry-stall";

import type { GameRef } from "@bibliothecadao/eternum/game-client";
import { Account } from "starknet";
import {
  entryOpensAt,
  entryTime,
  hasSeat,
  isGameEntryPreflightComplete,
  resolveGameEntryBlockingError,
  resolveGameEntryModalPhase,
  type GameEntryModalPhase as ModalPhase,
} from "./game-entry-phase";

import { parseRendererOptions } from "@/play/navigation/play-route";
import { resolveGameEntryTarget } from "./game-entry-navigation";
import { isSelectedWorldEntityWaitAborted, waitForSelectedWorldEntityState } from "./selected-world-entity-wait";
import { useWallClockSeconds } from "@/shell/use-now";

const SETTLEMENT_SYNC_TIMEOUT_MS = 90000;
const SEASON_SETTLEMENT_COUNT = 1;
const ENTRY_DIRECTORY_REFETCH_MS = 10_000;
const FOUND_FREELY: FoundingChoice = { realmId: null, order: null, devRealm: null };

type SettlementStatus = {
  settledCount: number;
  canPlay: boolean;
};

type SettleStage = "idle" | "settling" | "taken" | "syncing" | "done" | "error";
const isFoundingTaken = (stage: SettleStage): boolean => stage === "taken" || stage === "syncing";

const deriveSettlementStatus = ({
  snapshot,
  expectedSettlementCount,
}: {
  snapshot: SettlementSnapshot;
  expectedSettlementCount: number;
}): SettlementStatus => {
  const settledCount = Math.max(0, snapshot.settledCount);
  const canPlay =
    snapshot.hasSettledStructure ||
    (snapshot.hasSettlementRecord && settledCount >= Math.max(1, expectedSettlementCount));

  return {
    settledCount,
    canPlay,
  };
};

interface GameEntryModalProps {
  isOpen: boolean;
  game: GameRef;
  isSpectateMode?: boolean;
  autoSettleEnabled?: boolean;
  /** Entry intent for route-owned landing entry */
  entryIntent?: "play" | "settle";
}

export const GameEntryModal = ({
  isOpen,
  game: routedGame,
  isSpectateMode = false,
  autoSettleEnabled = false,
  entryIntent = "play",
}: GameEntryModalProps) => {
  // The route rebuilds its game ref on every render; effects key on the ref's values, not its identity.
  const { chainId, gameId } = routedGame;
  const game = useMemo<GameRef>(() => ({ chainId, gameId }), [chainId, gameId]);
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const sessionStatus = useIdentitySession().status;
  const account = useAccountStore((state) => state.account);
  const [registeredRealmId, setRegisteredRealmId] = useState<number | null>(null);
  const [settlementError, setSettlementError] = useState<string | null>(null);
  const accountError = useAccountStore((state) => state.provisioningError);
  const markOpening = useAutoSettleStore((state) => state.markOpening);
  const markSettling = useAutoSettleStore((state) => state.markSettling);
  const markCompleted = useAutoSettleStore((state) => state.markCompleted);
  const markFailed = useAutoSettleStore((state) => state.markFailed);
  const autoSettleAttemptedRef = useRef(false);
  const lastChoiceRef = useRef(FOUND_FREELY);
  const autoSettleEntryKey = useMemo(() => {
    if (!account?.address) return null;
    return createAutoSettleEntryKey({ ...game, walletAddress: account.address });
  }, [account?.address, game]);
  const playerFeltAddress = useMemo(() => toPaddedFeltAddress(account?.address), [account?.address]);

  // The game's directory row is the one source for entry: it is polled while the modal waits on readiness.
  const gameEntry = useGameEntry(game, {
    enabled: isOpen,
    player: playerFeltAddress,
    refetchIntervalMs: ENTRY_DIRECTORY_REFETCH_MS,
  });
  const isCheckingWorldAvailability = gameEntry.data === undefined && gameEntry.error == null;
  const worldMeta = gameEntry.data ?? null;
  const hasWorldMeta = worldMeta !== null;
  const worldName = worldMeta?.name ?? words.homeStep.gameName(game.gameId);
  const worldMode = worldMeta?.mode ?? "unknown";
  const isEternumMode = worldMode === "eternum";
  const isFrontierMode = worldMode === "frontier";
  const isSeasonMode = isEternumMode || isFrontierMode;
  const isDevMode = worldMeta?.dev_mode_on === true;
  const isEternumDevMode = isEternumMode && isDevMode;
  const [devSettlementTarget, setDevSettlementTarget] = useState<number | null>(null);
  const resolvedEntryIntent = isSpectateMode ? "spectate" : entryIntent;
  const entryContext = useMemo(
    () =>
      resolveEntryContextFromLandingSelection({
        selection: game,
        intent: resolvedEntryIntent,
        autoSettle: autoSettleEnabled,
      }),
    [autoSettleEnabled, game, resolvedEntryIntent],
  );
  const [preflightError, setPreflightError] = useState<Error | null>(null);
  const [preflightRetryNonce, setPreflightRetryNonce] = useState(0);
  const [settlementCheckComplete, setSettlementCheckComplete] = useState(false);

  // Settlement state
  const [settleStage, setSettleStage] = useState<SettleStage>("idle");
  const [isSettling, setIsSettling] = useState(false);
  const [settledRealmCount, setSettledRealmCount] = useState(0);
  const [hasHome, setHasHome] = useState(false);
  const [takenRealmIds, setTakenRealmIds] = useState<number[]>([]);
  const choosesAspect = isFrontierMode && worldMeta?.aspect_members != null;

  const expectedSettlementCount = SEASON_SETTLEMENT_COUNT;
  const hasEnteredGameRef = useRef(false);
  const entityWaitAbortControllerRef = useRef<AbortController | null>(null);

  const navigationEntryContext = entryContext;
  useEffect(() => {
    hasEnteredGameRef.current = false;
  }, [isOpen, chainId, gameId]);

  const resetBootstrapDependentState = useCallback(() => {
    setPreflightError(null);
    setHasHome(false);
    setTakenRealmIds([]);
    setSettlementCheckComplete(false);
    setSettleStage("idle");
    setIsSettling(false);
    setSettledRealmCount(0);
    setDevSettlementTarget(null);
    setRegisteredRealmId(null);
    setSettlementError(null);
  }, []);

  const beginEntityWait = useCallback((): AbortSignal => {
    entityWaitAbortControllerRef.current?.abort();
    const controller = new AbortController();
    entityWaitAbortControllerRef.current = controller;
    return controller.signal;
  }, []);

  useEffect(() => {
    if (!isOpen) {
      entityWaitAbortControllerRef.current?.abort();
      entityWaitAbortControllerRef.current = null;
      return;
    }

    return () => {
      entityWaitAbortControllerRef.current?.abort();
      entityWaitAbortControllerRef.current = null;
    };
  }, [game, isOpen]);

  const nowSeconds = useWallClockSeconds(isOpen);
  const time = worldMeta ? entryTime(worldMeta, nowSeconds) : "open";
  const canPlay = isSeasonMode ? hasHome : worldMeta !== null && hasSeat(worldMeta);
  const checksComplete = settlementCheckComplete || !isSeasonMode;
  const entryPreflightComplete = isGameEntryPreflightComplete({
    isSpectateMode,
    hasAccount: account != null,
    settlementCheckComplete: checksComplete,
  });
  const bootstrapStatus: "idle" | "pending-world" | "loading" | "ready" | "error" = preflightError
    ? "error"
    : isCheckingWorldAvailability || !entryPreflightComplete
      ? "loading"
      : "ready";
  const worldAvailabilityErrorMessage = gameEntry.error instanceof Error ? gameEntry.error.message : null;
  const phaseError = useMemo(
    () =>
      preflightError ??
      resolveGameEntryBlockingError({
        worldAvailabilityErrorMessage,
        isCheckingWorldAvailability,
        isWorldAvailable: gameEntry.data === undefined ? null : gameEntry.data !== null,
        hasWorldMeta: worldMeta != null,
        worldMode,
      }),
    [preflightError, worldAvailabilityErrorMessage, isCheckingWorldAvailability, gameEntry.data, worldMeta, worldMode],
  );

  // The doorway shows a calm retry; what went wrong is for the console.
  useEffect(() => {
    if (phaseError) console.error("game_entry_failed", { worldName, error: phaseError });
  }, [phaseError, worldName]);

  // Determine current phase
  const phase: ModalPhase = useMemo(() => {
    const result = resolveGameEntryModalPhase({
      bootstrapStatus,
      hasPhaseError: phaseError != null,
      isSpectateMode,
      worldMode,
      isCheckingWorldAvailability,
      hasWorldMeta: worldMeta != null,
      hasAccount: account != null,
      isSeasonMode,
      checksComplete,
      canPlay,
      isEternumDevMode,
      isSettlingAdditionalRealm: devSettlementTarget !== null,
      time,
    });

    return result;
  }, [
    account,
    bootstrapStatus,
    isEternumDevMode,
    devSettlementTarget,
    phaseError,
    isSpectateMode,
    checksComplete,
    canPlay,
    time,
    isSeasonMode,
    isCheckingWorldAvailability,
    worldMode,
    worldMeta,
  ]);

  const readSettlementSnapshot = useCallback(async (): Promise<SettlementSnapshot | null> => {
    if (!account?.address || !hasWorldMeta) return null;
    return fetchSettlementSnapshot(game, account.address);
  }, [account?.address, game, hasWorldMeta]);

  const syncSettlementStateFromSnapshot = useCallback(
    (snapshot: SettlementSnapshot) => {
      const status = deriveSettlementStatus({
        snapshot,
        expectedSettlementCount: expectedSettlementCount,
      });
      setRegisteredRealmId(snapshot.heldRealmId);
      setTakenRealmIds(snapshot.takenRealmIds);
      setSettledRealmCount(status.settledCount);
      setHasHome(status.canPlay);
      return status;
    },
    [expectedSettlementCount],
  );

  const waitForSettlementTarget = useCallback(
    async (targetSettleCount: number): Promise<SettlementSnapshot> => {
      const observation = await waitForSelectedWorldEntityState({
        ...game,
        description: "settlement indexing",
        isTarget: ({ status }) => status != null && status.settledCount >= Math.max(1, targetSettleCount),
        read: async () => {
          const snapshot = await readSettlementSnapshot();
          return {
            snapshot,
            status: snapshot ? syncSettlementStateFromSnapshot(snapshot) : null,
          };
        },
        signal: beginEntityWait(),
        slowAfterMs: SETTLEMENT_SYNC_TIMEOUT_MS,
      });

      if (!observation.snapshot) {
        throw new Error("Settlement subscription matched without an indexed settlement snapshot.");
      }
      return observation.snapshot;
    },
    [beginEntityWait, game, readSettlementSnapshot, syncSettlementStateFromSnapshot],
  );

  // Check settlement status after bootstrap completes
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (!isSeasonMode) {
      return;
    }

    if (isSpectateMode) {
      setHasHome(true);
      setSettlementCheckComplete(true);
      return;
    }

    const checkSettlementStatus = async () => {
      try {
        if (!account?.address) return;

        const snapshot = await readSettlementSnapshot();
        if (!snapshot) {
          setHasHome(false);
          setSettlementCheckComplete(true);
          return;
        }
        syncSettlementStateFromSnapshot(snapshot);

        setSettlementCheckComplete(true);
      } catch (error) {
        setPreflightError(error instanceof Error ? error : new Error("Failed to check settlement status."));
        setHasHome(false);
        setSettlementCheckComplete(true);
      }
    };

    void checkSettlementStatus();
  }, [
    account,
    isSeasonMode,
    isOpen,
    isSpectateMode,
    worldName,
    preflightRetryNonce,
    game,
    isFrontierMode,
    readSettlementSnapshot,
    syncSettlementStateFromSnapshot,
  ]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    resetBootstrapDependentState();
    // The display name arrives with the directory; only another game resets the modal.
  }, [game, isOpen, resetBootstrapDependentState]);

  // Retry handler
  const handleRetry = useCallback(() => {
    resetBootstrapDependentState();
    setPreflightError(null);
    setPreflightRetryNonce((current) => current + 1);
  }, [resetBootstrapDependentState]);

  const enterGame = useCallback(
    (spectate: boolean) => {
      if (!navigationEntryContext || hasEnteredGameRef.current) {
        return;
      }

      hasEnteredGameRef.current = true;
      markGameEntryMilestone("enter-game-started");

      const entryTarget = resolveGameEntryTarget({
        chainId: navigationEntryContext.chainId,
        gameId: navigationEntryContext.gameId,
        structureEntityId: useUIStore.getState().structureEntityId,
        worldMapReturnPosition: useUIStore.getState().worldMapReturnPosition,
        isSpectateMode: spectate,
        founded: settleStage === "done",
        renderer: parseRendererOptions(new URLSearchParams(window.location.search)),
      });

      // The doorway gives its place in history to the game: Back from the map leaves for where the player came from,
      // never onto a doorway that enters the booted game again.
      navigate(entryTarget.url, { replace: true });
      window.dispatchEvent(new Event("urlChanged"));
    },
    [navigate, navigationEntryContext, settleStage],
  );
  const handleEnterGame = useCallback(
    () => enterGame(navigationEntryContext?.intent === "spectate"),
    [enterGame, navigationEntryContext?.intent],
  );

  const finalizeSuccessfulSettlement = useCallback(() => {
    setSettleStage("done");
    if (autoSettleEnabled && autoSettleEntryKey) {
      markCompleted(autoSettleEntryKey);
    }
  }, [autoSettleEnabled, autoSettleEntryKey, markCompleted]);

  const finalizeFailedSettlement = useCallback(
    (error: Error) => {
      console.error("[GameEntryModal] Settlement failed", { worldName, error });
      setSettleStage("error");
      const refusal = refusalOf(error);
      setSettlementError(refusal ? REFUSAL_LINES[refusal] : error.message);
      if (autoSettleEnabled && autoSettleEntryKey) {
        markFailed(autoSettleEntryKey, error.message);
      }
    },
    [autoSettleEnabled, autoSettleEntryKey, markFailed, worldName],
  );

  // Settlement is an authenticated, recorded action.
  const handleSettle = useCallback(
    async (choice: FoundingChoice) => {
      const { realmId, order, devRealm } = choice;
      lastChoiceRef.current = choice;
      if (!isSeasonMode) {
        return;
      }
      if (!account) return;

      const resumeTap = holdTap();
      setSettlementError(null);
      setIsSettling(true);
      if (autoSettleEnabled && autoSettleEntryKey) {
        markSettling(autoSettleEntryKey, Date.now());
      }

      try {
        if (!worldMeta) {
          throw new Error("World configuration is still loading. Please wait a moment and try again.");
        }
        const signer = account as unknown as Account;

        const initialSnapshot = await readSettlementSnapshot();
        if (isEternumDevMode && !initialSnapshot) throw new Error("Settlement state is still loading.");
        if (initialSnapshot) {
          const initialStatus = syncSettlementStateFromSnapshot(initialSnapshot);
          if (initialStatus.canPlay && !isEternumDevMode) {
            finalizeSuccessfulSettlement();
            return;
          }
        }

        const settlementTarget = isEternumDevMode ? (initialSnapshot?.settledCount ?? 0) + 1 : expectedSettlementCount;
        if (isEternumDevMode) setDevSettlementTarget(settlementTarget);
        if (isFrontierMode && initialSnapshot?.heldRealmId == null && realmId !== null) {
          await registerHomeSource(game, realmId);
        }
        setSettleStage("settling");
        await submitGameCommand(navigationEntryContext, async (client) => {
          resumeTap();
          const sent = await client.setup.systemCalls.settle_season({
            signer,
            selectedRealm: devRealm ?? undefined,
            order: order ?? undefined,
          });
          setSettleStage("taken");
          return sent;
        }).catch((error) => {
          const asksForTheFirstHome = settlementTarget === expectedSettlementCount;
          if (!asksForTheFirstHome || !isHomeAlreadyFounded(error)) throw error;
        });

        setSettleStage("syncing");
        const finalSnapshot = await waitForSettlementTarget(settlementTarget);

        const finalStatus = syncSettlementStateFromSnapshot(finalSnapshot);
        if (!finalStatus.canPlay) {
          throw new Error("Settlement is still syncing. Please try again if the world does not unlock shortly.");
        }

        setDevSettlementTarget(null);
        finalizeSuccessfulSettlement();
      } catch (error) {
        if (isSelectedWorldEntityWaitAborted(error)) return;
        finalizeFailedSettlement(error instanceof Error ? error : new Error("Settlement failed"));
      } finally {
        setIsSettling(false);
      }
    },
    [
      autoSettleEnabled,
      autoSettleEntryKey,
      account,
      expectedSettlementCount,
      game,
      isFrontierMode,
      finalizeFailedSettlement,
      finalizeSuccessfulSettlement,
      isSeasonMode,
      isEternumDevMode,
      markSettling,
      syncSettlementStateFromSnapshot,
      waitForSettlementTarget,
      worldMeta,
      readSettlementSnapshot,
      navigationEntryContext,
    ],
  );

  useEffect(() => {
    if (!isOpen || !autoSettleEnabled || !autoSettleEntryKey) return;

    autoSettleAttemptedRef.current = false;
    markOpening(autoSettleEntryKey, Date.now());
  }, [autoSettleEnabled, autoSettleEntryKey, isOpen, markOpening]);

  // A Frontier player with nothing to choose (a ticket or a free home, no Realm) has their realm created without a press;
  // an Eternum entry founds by itself when its link asks (autoSettle).
  const { nothingToChoose } = useHeldHomes(takenRealmIds, null);
  const foundsOnItsOwn =
    (isEternumMode && autoSettleEnabled) ||
    (isFrontierMode && worldMeta !== null && nothingToChoose && registeredRealmId === null && !choosesAspect);
  useEffect(() => {
    if (!foundsOnItsOwn || phase !== "settlement" || isSettling || autoSettleAttemptedRef.current) {
      return;
    }

    autoSettleAttemptedRef.current = true;
    void handleSettle(FOUND_FREELY);
  }, [foundsOnItsOwn, handleSettle, isSettling, phase]);
  // Auto-enter game when ready (spectate mode or already settled players)
  useEffect(() => {
    const shouldAutoEnter = isOpen && phase === "ready" && (entryIntent === "play" || settleStage === "done");
    if (shouldAutoEnter) {
      handleEnterGame();
    }
  }, [isOpen, phase, handleEnterGame, entryIntent, settleStage]);

  const online = useOnline();
  const entryStalled = useEntryStalled(`${phase}:${sessionStatus}:${settleStage}`);

  if (!isOpen) return null;

  // The Realm step asks: the homes to choose from, and Create your realm. It asks again after a failed creation, the
  // failure said over it, whether the player pressed or the realm was being created without a press.
  const choosingHome =
    phase === "settlement" &&
    isSeasonMode &&
    ((!foundsOnItsOwn && settleStage === "idle") || (isFrontierMode && settleStage === "error"));
  const clearSettlementFailure = () => {
    setSettlementError(null);
    setSettleStage((stage) => (stage === "error" ? "idle" : stage));
  };
  const waitsItsTurn = isFoundingTaken(settleStage) && online;
  const stalled = entryStalled && !choosingHome && !waitsItsTurn;
  const view = doorwayView({
    source: "entry",
    phase,
    audience: isSpectateMode ? "spectator" : "player",
    signedIn: sessionStatus === "signed-in",
    accountError,
    foundingFailed: settleStage === "error" && !isFrontierMode,
    stalled,
  });
  const retry = () => {
    if (accountError || stalled) pageNavigation.reload();
    else if (settleStage === "error") void handleSettle(lastChoiceRef.current);
    else handleRetry();
  };

  return (
    <>
      {!choosingHome && (
        <GateHold
          view={view}
          opensAt={worldMeta && entryOpensAt(worldMeta.mode, worldMeta.clock)}
          retry={retry}
          signIn={() => requestSignIn()}
          watch={() => enterGame(true)}
          results={resultsHref(game)}
        />
      )}
      {worldMeta && phase === "settlement" && isSeasonMode && (
        <RealmFounding
          key={`${chainId}:${gameId}:${account?.address}`}
          game={game}
          entry={worldMeta}
          asking={choosingHome}
          founding={isSettling}
          takenRealmIds={takenRealmIds}
          registeredRealmId={registeredRealmId}
          refusal={settlementError}
          onPick={clearSettlementFailure}
          onFound={(choice) => void handleSettle(choice)}
        />
      )}
      {phase === "ready" && !isSpectateMode && isEternumDevMode && (
        <AnotherRealm
          found={() => {
            setDevSettlementTarget(settledRealmCount + 1);
            setSettleStage("idle");
          }}
          enter={() => enterGame(false)}
        />
      )}
    </>
  );
};
