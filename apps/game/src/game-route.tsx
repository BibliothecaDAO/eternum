import { MusicRouter } from "@/audio";
import { FrontierMusic } from "@/ui/features/frontier/music/frontier-music";
import { getGameModeId } from "@/config/game-modes";
/**
 * Game route module - lazy loaded to avoid pulling heavy deps (World, native contracts, Three.js, etc.)
 * into the landing page bundle.
 */
import { ErrorBoundary, WorldLoading } from "@/ui/shared";
import { TransactionAudioCues } from "@/ui/shared/components/transaction-audio-cues";
import { useEffect, useLayoutEffect } from "react";
import { PlaySceneHandoff } from "./game-entry/play-scene-handoff";
import { markGameEntryMilestone } from "./ui/layouts/game-entry-timeline";
import { Navigate } from "react-router-dom";
import { GameFinalizedError } from "@bibliothecadao/eternum/game-sync";
import type { Account, AccountInterface } from "starknet";
import { usePlayRouteBootController } from "./game-entry/play-route-boot";
import { usePlayRouteReadinessStore } from "./game-entry/play-route-readiness-store";
import { GameProvider } from "./hooks/context/game-context";
import { useTransactionListener } from "./hooks/use-transaction-listener";
import type { SetupResult } from "./init/bootstrap";
import { NewsHeadlineBridge } from "./ui/features/news-headlines";
import { StoryEventAudioCues } from "./ui/features/story-events";
import { PlayRouteDoorway } from "./ui/features/game-entry/doorway/play-route-doorway";
import { presentUncovered } from "./three/presented-results";
import { useBootDocumentState } from "./ui/modules/boot-loader";
import { World } from "./ui/layouts/world";
import { refusalOf, resolveGameRouteView } from "./game-route.utils";
import type { BootstrapTask } from "./game-entry/bootstrap-controller";

if (import.meta.env.DEV) void import("./hooks/store/transaction-debug");

type ReadyAppProps = {
  backgroundImage: string;
  setupResult: SetupResult;
  account: Account | AccountInterface;
};

const TransactionListenerBridge = () => {
  useTransactionListener();
  return null;
};

const GameMusic = () => {
  const modeId = getGameModeId();
  return modeId === "frontier" ? <FrontierMusic /> : <MusicRouter playlist={modeId} waitsForWorld />;
};

const ReadyApp = ({ backgroundImage, setupResult, account }: ReadyAppProps) => {
  return (
    <GameProvider value={setupResult} account={account}>
      <GameMusic />
      <ErrorBoundary>
        <PlaySceneHandoff />
        <StoryEventAudioCues />
        <NewsHeadlineBridge />
        <TransactionListenerBridge />
        <TransactionAudioCues />
        <World backgroundImage={backgroundImage} />
        <WorldLoading />
      </ErrorBoundary>
    </GameProvider>
  );
};

const resolveCurrentTaskLabel = ({
  currentTask,
  phase,
  tasks,
}: {
  currentTask: string | null;
  phase: string;
  tasks: BootstrapTask[];
}): string => {
  const activeTask = currentTask
    ? tasks.find((task) => task.id === currentTask)
    : tasks.find((task) => task.status === "running");
  return activeTask?.label ?? currentTask ?? phase;
};

const GameRoute = ({ backgroundImage }: { backgroundImage: string }) => {
  const state = usePlayRouteBootController();
  const { phase, setupResult, account, retry, isReconnectRequired, currentTask, tasks, bootToken, reconnectError } =
    state;
  const hasActiveBoot = bootToken > 0;
  const sceneFailed = usePlayRouteReadinessStore((readiness) => readiness.sceneFailure !== null);
  const routeView = resolveGameRouteView({
    phase,
    hasSetupResult: hasActiveBoot && setupResult !== null,
    hasAccount: account !== null,
    isReconnectRequired,
    sceneFailed,
  });
  useBootDocumentState(
    phase === "ready" ? "app-ready" : "app-loading",
    phase === "ready" ? "boot_world_visible" : "boot_react_loader_visible",
  );

  useEffect(() => {
    markGameEntryMilestone("overlay-mounted");
  }, [bootToken]);
  // The doorway leaves in this commit, uncovering the scene drawn under it.
  useLayoutEffect(() => {
    if (phase === "ready") presentUncovered("entered");
  }, [phase]);

  const currentTaskLabel = resolveCurrentTaskLabel({ currentTask, phase, tasks });

  if (routeView === "redirect") {
    return <Navigate to="/" replace />;
  }

  const hasGameContext = routeView === "ready" && setupResult !== null && account !== null;
  return (
    <>
      {phase !== "ready" && (
        <PlayRouteDoorway
          phase={phase}
          audience={state.resolvedRequest?.entryMode === "spectator" ? "spectator" : "player"}
          setup={hasGameContext ? setupResult : null}
          accountError={reconnectError}
          ended={state.error instanceof GameFinalizedError}
          refused={refusalOf(state.error)}
          retry={retry}
          currentTaskLabel={currentTaskLabel}
        />
      )}
      {hasGameContext && (
        <ReadyApp key={bootToken} backgroundImage={backgroundImage} setupResult={setupResult} account={account} />
      )}
    </>
  );
};

/** @public Lazy route entry consumed by app-level dynamic imports. */
export default GameRoute;
