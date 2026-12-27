import { DEV_MODE_ENABLED } from "@/utils/dev-mode";
import { useOpenGameSeats } from "@/hooks/use-watched-side";
import { ArmyMovementLatencyOverlay } from "../debug/army-movement-latency-overlay";
import { DevSyncOverlay } from "../debug/dev-sync-overlay";
import { ActionTimelineOverlay } from "../debug/action-timeline-overlay";
import { SurfaceHost } from "../design-system/molecules/popover";
import { Tooltip } from "../design-system/molecules/tooltip";
import { ContextMenu } from "../features/world/components/context-menu/context-menu";
import { GameChatConnection } from "@/ui/features/social/realtime-chat/game-chat";
import { useIsHeldAtTheGate } from "@/launcher/gate/crossing";
import { useHudMode } from "@/hooks/use-hud-mode";
import { GameCycleEffects } from "../shared/components/game-cycle-effects";
import { BlockTimestampPoller } from "../shared/components/block-timestamp-poller";
import { ActionRunners } from "../action-runners";
import { ExpeditionRollover } from "../features/world/components/expeditions/expedition-rollover";
import { useExpeditionRules } from "../features/frontier/frontier-home";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { hudFor, type HudKind, hudModeOf } from "./hud-for";
import { GameHud } from "./game-hud";
import { FLIGHT_TRACE_ENABLED, traceFlightCommit } from "@/three/flight-trace";
import { Profiler, type ReactNode } from "react";
import { ViewChange } from "./view-change";

export const World = () => {
  const isHeld = useIsHeldAtTheGate();
  return (
    <>
      {/* Background managers and effects (no UI) */}
      <BackgroundSystems />

      {/* Main world layer */}
      {!isHeld && <WorldLayer />}
    </>
  );
};

const WorldLayer = () => {
  const rules = useExpeditionRules();
  const mode = useGameModeConfig().id;
  const hud = hudFor(mode, rules !== null);
  useHudMode(hudModeOf(mode));
  useOpenGameSeats();
  const game = (
    <TracedHud>
      <GameChatConnection />
      <GameHud hud={hud} rules={rules} />
    </TracedHud>
  );
  return (
    <>
      <ExpeditionRollover />
      <ViewChange mode={hudModeOf(mode)} />
      {isWebHud(hud) ? <WebHudLayer>{game}</WebHudLayer> : game}
      <ArmyMovementLatencyOverlay />
      <ActionTimelineOverlay />
      {DEV_MODE_ENABLED && <DevSyncOverlay />}
    </>
  );
};

const TracedHud = ({ children }: { children: ReactNode }) =>
  FLIGHT_TRACE_ENABLED ? (
    <Profiler id="hud" onRender={(id, phase, actualDuration) => traceFlightCommit(id, phase, actualDuration)}>
      {children}
    </Profiler>
  ) : (
    children
  );

const isWebHud = (hud: HudKind): boolean => hud === "blitz" || hud === "shared";

const WebHudLayer = ({ children }: { children: ReactNode }) => (
  <div
    onClick={(e) => e.stopPropagation()}
    onDoubleClick={(e) => e.stopPropagation()}
    onMouseMove={(e) => e.stopPropagation()}
    id="world"
    className="world-selector fixed antialiased top-0 left-0 z-0 w-screen h-dvh overflow-hidden ornate-borders pointer-events-none"
  >
    <SurfaceHost />
    {children}
    <ContextMenu />
    <Tooltip />
  </div>
);

/**
 * Background systems that run without rendering UI.
 * These manage state synchronization, automation, and global modals.
 */
const BackgroundSystems = () => (
  <>
    <ActionRunners />
    <BlockTimestampPoller />
    <GameCycleEffects />
  </>
);
