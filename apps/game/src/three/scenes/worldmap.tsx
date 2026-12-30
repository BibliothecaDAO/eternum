import { setActiveTerrainBiomeMap } from "../structures/structure-ground";
import { coverMap, mapIsClear } from "../map-veil";
import { surfaceWeather, type WeatherPlace } from "../managers/weather-front";
import { mapDayIndexOf } from "@bibliothecadao/eternum/expeditions";
import { deepBoardView } from "../terrain/deep-lands";
import type { LayerClimate } from "../terrain/layer-biomes";
import type { GroundContacts } from "../terrain/ground-contacts";
import { DarkPassage } from "../terrain/dark-passage";
import { darkShadow } from "../terrain/terrain-fog-field";
import { mistAnimationTime } from "../effects/endgame/state";
import { etherealSurfaceAt } from "../terrain/ethereal-depths";
import type { EtherealSurface } from "../terrain/ethereal-depths";
import { words, rankedText } from "@/ui/design-system/kit/words";
import { veilIsNear, type endgameFrame } from "../effects/endgame/sequence";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { resolveExplorerTroops } from "@bibliothecadao/eternum/troop-stamina";
import { worldHexToWorld, isWithinWorldOriginReach, setWorldOrigin } from "../world-origin";
import { markShadowCastersChanged } from "../shadow-refresh-policy";
import { forgetCameraView, publishCameraView } from "./worldmap-camera-view";
import { followArmyCrossing } from "./worldmap-layer-follow";
import { SelectedArmyOrders } from "./worldmap-selected-army-orders";
import { landAround, landEdgesFor } from "./worldmap-land-edges";
import type { LandEdgeHex } from "../managers/land-edge-layer";
import { LAYER_PLACES, ResourcesIds, TileOccupier, type MapLayer } from "@bibliothecadao/types";
import { SpireManager } from "../managers/spire-manager";
import { MapSiteManager } from "../managers/map-site-manager";
import type { AtmosphereEnvironment } from "../effects/world-atmosphere-controller";
import { MIST_FOCUS } from "../terrain/terrain-mist-node";
import { DeepArenaManager } from "../managers/deep-arena-manager";
import { activeMapLayer } from "@/three/map-layer";
import type { ReactNode } from "react";
import { projectHexEastEdgeToScreen, projectHexToScreen } from "@/three/utils/project-hex-to-screen";
import { playRevealYield } from "@/ui/motion/moments/reveal-yield";
import { isFirstWin, playSiteClear } from "@/ui/features/frontier/sites/site-clear-moment";
import { sendSiteUse, siteUseFacts, usableSiteAt } from "@/ui/features/frontier/sites/use-site";
import { canIssueOrders, refusedBeforePlay } from "@/utils/can-issue-orders";
import { openArmyDeployment } from "@/ui/features/military/utils/open-army-deployment";
import { publishMapSelection } from "@/observability/map-selection";
import { resolveSpawnActionPath } from "./worldmap-army-deployment";
import {
  tellFirstPicturesDrawn,
  tellGroundStands,
  tellProgramsReady,
  whenModelPreparationSettles,
} from "@/three/model-preparation";
import { drawFirstTimeInSteps } from "@/three/first-draw-steps";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import { playUnitCommandSound, playUnitCommandSoundForWorldmapAction } from "@/audio/unit-command-audio";
import { ATTACK_SURFACES, QUICK_ATTACK_SURFACE, usePopoverStore } from "@/hooks/store/use-popover-store";
import { runWithFrameWorkOwner } from "@/three/frame-work-owner";
import { VERBOSE_LOGS_ENABLED, verboseLog } from "@/utils/dev-mode";
import { formatReadableErrorForConsole } from "@/utils/error-message";
import { requestFrameOrTimeout } from "@/utils/frame-or-timeout";
import { armyHomeStructureId } from "@/utils/native-id";
import { toast } from "@/ui/features/event-feed/notify";

import { useConnectionStore } from "@/hooks/store/use-connection-store";
import { accountAddress, useAccountStore } from "@/hooks/store/use-account-store";
import { resolveMovementStamina, type MovementStaminaResolution } from "@/lib/army-stamina/movement-affordability";
import { resolveStoredWorldmapCameraDistance, useCameraZoomStore } from "@/hooks/store/use-camera-zoom-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import {
  getCurrentPlayRouteBootToken,
  onPlayRouteBootStarted,
  usePlayRouteReadinessStore,
} from "@/game-entry/play-route-readiness-store";
import { parsePlayRoute } from "@/play/navigation/play-route";
import { resolvePlayRouteWorldPosition } from "@/play/navigation/play-route-target";
import { type DoubleClickTarget, runWorldmapDoubleClick } from "./worldmap-double-click";
import { HEX_SIZE, WORLD_CHUNK_CONFIG } from "@/three/constants";
import { ArmyManager } from "@/three/managers/army-manager";
import { BattleDirectionManager } from "@/three/managers/battle-direction-manager";
import { HoverHexManager } from "@/three/managers/hover-hex-manager";
import { SelectedHexManager } from "@/three/managers/selected-hex-manager";
import { groundLightStrength } from "@/utils/cycle-progress";
import { OwnershipRingLayer } from "@/three/managers/ownership-ring-layer";
import { bindOwnershipRings } from "./worldmap-ownership-rings";
import type { Aim } from "@/three/managers/path-renderer";
import { bindMapSelection, selectedArmyTarget } from "./worldmap-map-selection";
import { reportSelectedArmy } from "./worldmap-selected-army-report";
import { areFightFiguresHeld, useFightHoldStore } from "../combat/fight-hold";
import { useFoeBlockStore } from "../map-plates/foe-block";
import { ORDER_PREVIEW_SURFACE, OrderPreview } from "./worldmap-order-preview";
import { StructureManager } from "@/three/managers/structure-manager";
import { FrameBudgetWorkQueue, type FrameBudgetWorkLane } from "@/three/frame-budget-work-queue";
import { reportSceneFailure, type SceneManager } from "@/three/scene-manager";
import { CameraView } from "@/three/scenes/camera-view";
import { CAMERA_CONFIG } from "@/three/constants";
import { ARMY_PLATE_HEIGHT } from "@/three/constants/army-constants";
import { type LabelOver, type SceneSetupContext, sceneHexOf } from "@/three/scenes/hexagon-scene";
import { placePositionOnTerrain, TERRAIN_GROUND_HEIGHT } from "@/three/terrain/terrain-surface";
import { settledGraphics, type RenderVisualProfile } from "@/three/render-profile";
import { compilesSlowlyOnAPhone } from "@/three/graphics-preferences";
import { hexCellKey } from "@/three/terrain/hex-cell-key";
import { observeEndingLand, type EndingLand } from "@/three/effects/endgame/ending-land";
import { LandRevealRing } from "@/three/effects/endgame/land-reveal-ring";
import { ASPECT_HEX } from "@/tokens";
import { SEASON_ENDING_TIMING } from "@/hooks/store/use-season-ending-store";
import { WorldmapPerfSimulation } from "@/three/scenes/worldmap-perf-simulation";
import type { CameraClaim } from "@/three/scenes/camera-moves";
import {
  diveThroughSpire,
  isCrossLayerExpeditionMove,
  resolveSpireCrossingPortal,
  type SpireDive,
  type SpireDiveStage,
} from "@/three/scenes/worldmap-spire-dive";
import { tellArmyPickedOnMap } from "@/three/scenes/worldmap-army-pick";
import { LAYER_VIEW_REQUEST_EVENT, type LayerViewRequest } from "@/three/scenes/worldmap-layer-request";
import { PLACE_VIEW_REQUEST_EVENT, type PlaceViewRequest } from "@/three/scenes/worldmap-place-request";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { LeftView } from "@/types";
import { ambushingFoesAt, darkGrowthPercent, isNearHome } from "@bibliothecadao/eternum/expeditions";
import {
  armyOaths,
  armyRealmSpire,
  cameraLayer,
  configManager,
  dayOf,
  expeditionDepth,
  expeditionLandAt,
  surfaceClimateAt,
  type ExpeditionRules,
  expeditionSpireAt,
  expeditionSpires,
  isArmyCrossing,
  isExpeditionRealm,
  hasTileOccupier,
  isOpenSpawnHex,
  isViewerOwner,
  NEUTRAL_BIOME_CLIMATE,
  Position,
  readExpeditionRules,
  expeditionCenter,
  DEEP_DEPTH,
  spawnRing,
  spireEtherealView,
  structureMapPosition,
} from "@bibliothecadao/eternum";
import {
  requireActiveGameSyncRuntime,
  getActiveGameSyncRuntime,
  type ArmySpatialProjectionChange,
  type StructureSpatialProjectionChange,
  type ArmySpatialRenderable,
  type StructureSpatialRenderable,
  type TileSpatialProjectionChange,
  type WorldSpatialHex,
  type TileSpatialRenderable,
  type WorldSpatialProjection,
  isStandingStructure,
  projectionChangesForLayer,
} from "@bibliothecadao/eternum/game-sync";
import {
  gameWorkerManager,
  type GameWorkerEntityHex,
  type GameWorkerExploredTile,
  type GameWorkerWorldState,
} from "../../managers/game-worker-manager";

import { FELT_CENTER } from "@/ui/config";
import { HelpModal } from "@/ui/features/military";
import { letGoOfClearedSite, letGoOfLostSelection } from "./worldmap-lost-selection";
import { traceFlightPlanner } from "../flight-trace";
import { QuickAttackPreview } from "@/ui/features/military/battle/quick-attack-preview";
import { markGameEntryMilestone, recordGameEntryDuration } from "@/ui/layouts/game-entry-timeline";
import {
  beginClientActionLatency,
  type ClientActionLatencyPhase,
  recordClientActionFailed,
  recordClientActionPhase,
  recordClientActionPreConfirmed,
  recordClientActionRendered,
  recordClientActionSubmitted,
} from "@/observability/client-action-latency";
import {
  currentArmy,
  deepZoneAt,
  deepMapSize,
  type DeepZone,
  safeInteger,
  type GameClientSetup as SetupResult,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import {
  ActionPath,
  ActionPaths,
  ActionType,
  BattleEventSystemUpdate,
  ExplorerRewardSystemUpdate,
  getBlockTimestamp,
  findArmyReach,
  getTileAt,
  isSupplyPost,
  type OrderRefusal,
  presentedMineKind,
  recordArmyMovementLatencyPhase,
  SelectableArmy,
  StaminaManager,
  StructureActionManager,
} from "@bibliothecadao/eternum";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { inFlight } from "@/hooks/store/use-actions-in-flight";
import { type SentCommand, sentTransactionHash } from "@/sync/action-outcome";
import { extractReadableErrorMessage } from "@/utils/error-message";
import {
  ActorType,
  BiomeType,
  ContractAddress,
  Direction,
  getDirectionBetweenAdjacentHexes,
  getNeighborHexes,
  HexEntityInfo,
  HexPosition,
  ID,
  Structure,
  StructureType,
} from "@bibliothecadao/types";
import throttle from "lodash/throttle";
import { Box3, Color, type Ray, Raycaster, Sphere, Vector2, Vector3 } from "three";
import { zoomTowardCursor } from "./worldmap-zoom/worldmap-zoom-anchor";
import { MapControls } from "three/addons/controls/MapControls.js";
import { WorldmapProceduralTerrain } from "@/three/terrain/worldmap-procedural-terrain";
import type { TerrainPresentationEvent } from "@/three/terrain/worldmap-procedural-terrain";
import { requireBiomeTypeFromId } from "@/three/managers/biome-colors";
import { MapPlateLayer } from "@/three/map-plates/map-plate-layer";
import { StrategicMarkerLayer, type StrategicArmyMarkerTier } from "@/three/managers/strategic-marker-layer";
import { structureMarkerKind } from "./worldmap-structure-marker-kind";
import { playerColorManager } from "@/three/systems/player-colors";
import { resolveWorldmapContentLadder, type WorldmapContentLadder } from "./worldmap-content-ladder";
import type { TerrainRoadAnchor, TerrainSettlementAnchor } from "@/three/terrain/terrain-types";
import type { GroundLights } from "@/three/terrain/ground-lights";
import type { TerrainSurface } from "@/three/terrain/terrain-surface";
import type { TerrainMovementInteraction } from "@/three/terrain/terrain-movement-effects";
import { afterWorldInteractive } from "@/game-entry/world-interactive";
import { FXManager, type FightLoss, type FoughtTroops, type TroopNumberPlace } from "../managers/fx-manager";
import { HoverLabelManager, type HoverLabelReconcileResult } from "../managers/hover-label-manager";
import {
  shouldReconcileWorldmapHover,
  type WorldmapHoverReconciliationSnapshot,
} from "./worldmap-hover-reconciliation";
import { resolveHighlightLayerPalette, resolveHoverVisualPalette } from "../managers/worldmap-interaction-palette";
import { SceneName } from "../types/common";
import { getWorldPositionForHex, isAddressEqualToAccount } from "../utils";
import {
  chunkKeyOf,
  getChunkCenter as getChunkCenterAligned,
  getChunkKeysContainingHexInRenderBoundsAnalytically,
  getRenderBounds,
  parseChunkKey,
  readChunkKey,
} from "../utils/chunk-geometry";
import {
  navigateToStructure,
  toggleMapHexView,
  selectNextStructure as utilSelectNextStructure,
} from "../utils/navigation";
import { SceneShortcutManager } from "../utils/shortcuts";
import { createWorldmapInteractionAdapter } from "./worldmap-interaction-adapter";
import { getLiveWorldmapEntityActions, resetWorldmapEntityActions } from "./worldmap-interaction-state";
import { resolveWorldmapHexClickPlan } from "./worldmap-selection-routing";
import {
  createWorldmapHydratedRefreshQueueState,
  flushWorldmapHydratedChunkRefreshQueue,
  queueWorldmapHydratedChunkRefresh,
  trackWorldmapHydratedRefreshQueueFlush,
  waitForWorldmapHydratedRefreshQueueIdle,
} from "./worldmap-hydrated-refresh-runtime";
import {
  renewWorldmapChunkRefreshRuntimeState,
  createWorldmapChunkRefreshRuntimeState,
  requestWorldmapChunkRefreshToken,
  runWorldmapChunkRefreshExecution,
  scheduleWorldmapChunkRefreshTimer,
  waitForWorldmapRequestedChunkRefresh,
} from "./worldmap-chunk-refresh-runtime";
import {
  createWorldmapChunkTransitionRuntimeState,
  resolveWorldmapChunkTransitionTimeoutRecovery,
  runWorldmapChunkTransition,
} from "./worldmap-chunk-transition-runtime";
import {
  settleWorldmapShortcutSelectionProtection,
  shouldResetWorldmapShortcutRefreshUiReason,
} from "./worldmap-shortcut-selection-runtime";
import { prepareWarpTravelChunk } from "./warp-travel-chunk-preparation";
import {
  WorldmapExactTerrainPreparationRuntime,
  type WorldmapExactTerrainPreparation,
} from "./worldmap-exact-terrain-preparation-runtime";
import { prepareWorldmapChunkSwitchRuntime } from "./worldmap-chunk-switch-runtime";
import { commitOwnedWorldmapPreparedTerrain } from "./worldmap-owned-terrain-commit";
import { handleWorldmapRefreshCommitRuntime } from "./worldmap-refresh-commit-runtime";
import { runWorldmapRefreshRuntime } from "./worldmap-refresh-runtime";
import {
  handleWorldmapCriticalManagerCatchUpFailures,
  runWorldmapCriticalManagerCatchUp,
  type WorldmapCriticalManagerCatchUpFailure,
} from "./worldmap-critical-manager-catchup-runtime";
import { runWorldmapArmySelectionRecovery } from "./worldmap-army-selection-recovery-runtime";
import {
  ARMY_SELECT_REQUEST_EVENT,
  takeArmySelectRequest,
  type ArmySelectRequest,
} from "./worldmap-army-select-request";
import {
  DEPLOY_ON_MAP_EVENT,
  type DeployOnMap,
  deployOrderPaths,
  deployShownOnMap,
  readDeployOnMap,
} from "./worldmap-deploy-request";
import { cameraHexOf, type CameraNavigation } from "./worldmap-camera-target";
import { onKeyboardOpened } from "@/hooks/use-keyboard-inset";
import {
  followArmyPowerUps,
  offerSelectedArmyOrdersAtOutcome,
  sendSelectedArmyTravel,
} from "./worldmap-army-order-selection";
import { dropNextOrder, queueNextOrder, takeNextOrder } from "./worldmap-next-order";
import { whenEntryDestinationSettled } from "@/game-entry/entry-destination";
import {
  attackConfirmsOnTileCard,
  ORDER_REQUEST_EVENT,
  isTouchHold,
  orderOnTap,
  orderVerbOnHud,
  pinsOrder,
  readOrderRequest,
  stepBackOnEscape,
} from "./worldmap-order-request";
import { mapLabelDrawing } from "@/ui/features/world/map-labels/map-label-drawing";
import { hudLayoutNow } from "@/hooks/helpers/use-compact-hud";
import { type OrderTip, orderFood, orderTip, type Short } from "@/ui/features/frontier/hud/order-tip";
import { realmStock } from "@/ui/features/frontier/hud/army-order";
import { realmWait, staminaShortfall, staminaWaitSeconds } from "@/ui/design-system/kit/reasons";
import { lessonGuidance, needsReframing } from "./lesson-highlights";
import { followLessonOnMap, lessonShownOnMap, type MapLesson } from "./worldmap-lesson-request";
import { openMapArea } from "@/three/utils/labels/hud-clearance";
import { lineSizeOnPage, type PlacedLine, PointerOrderTip } from "./worldmap-order-tip";
import { getGameModeId } from "@/config/game-modes";
import {
  resolveEntityActionPathLookup,
  resolveEntityActionPathsTransitionTokenForForcedRefresh,
  resolveEntityActionPathsTransitionTokenSync,
  resolvePendingChunkRefreshUiReason,
  shouldRequestTileRefreshForStructureBoundsChange,
  shouldClearEntitySelectionForEntityActionTransition,
  shouldClearEntitySelectionForMissingActionPathOwnership,
  shouldForceShortcutNavigationRefresh,
  shouldRunShortcutForceFallback,
  shouldRunManagerUpdate,
  shouldForceChunkRefreshForZoomDistanceChange,
  waitForChunkTransitionToSettle,
} from "./worldmap-chunk-transition";
import { createWorldmapChunkPolicy } from "./worldmap-chunk-policy";
import { WorldmapCombatPresentation } from "./worldmap-combat-presentation";
import { WorldmapHoverLabelRecovery, type HoverLabelRecoveryReason } from "./worldmap-hover-label-recovery";
import { WorldmapTerrainVisibilityHealthMonitor } from "./worldmap-terrain-visibility-health-monitor";
import { WorldmapZoomCoordinator } from "./worldmap-zoom/worldmap-zoom-coordinator";
import {
  normalizeWorldmapWheelDelta,
  resolveWorldmapWheelPixelDelta,
} from "./worldmap-zoom/worldmap-zoom-input-normalizer";
import {
  createWorldmapZoomRefreshPlannerState,
  planWorldmapZoomRefresh,
} from "./worldmap-zoom/worldmap-zoom-refresh-planner";
import type { WorldmapCameraSnapshot, ZoomIntent } from "./worldmap-zoom/worldmap-zoom-types";
import {
  resolveWorldmapChunkRefreshDebounceMs,
  shouldDelayWorldmapChunkSwitch,
  type WorldmapForceRefreshReason,
} from "./worldmap-chunk-switch-delay-policy";
import {
  applyWorldmapSwitchOffRuntimeState,
  invalidateWorldmapSwitchOffTransitionState,
} from "./worldmap-runtime-lifecycle";
import { installWorldmapDebugHooks, uninstallWorldmapDebugHooks } from "./worldmap-debug-hooks";
import { destroyWorldmapOwnedManagers } from "./worldmap-ownership-lifecycle";
import {
  shouldRejectCachedExploredTerrainSnapshot,
  shouldRejectCachedTerrainFingerprintMismatch,
  shouldRejectCachedTerrainSnapshot,
} from "./worldmap-cache-safety";
import {
  getRenderAreaKeyForChunk as getCanonicalRenderAreaKeyForChunk,
  getRenderFetchBoundsForArea as getCanonicalRenderFetchBoundsForArea,
  isHexInsideAnyBounds,
} from "./worldmap-chunk-bounds";
import { resolveTerrainPresentationWorldBounds } from "./worldmap-terrain-bounds-policy";
import { getRenderOverlapChunkKeys, getRenderOverlapNeighborChunkKeys } from "./worldmap-chunk-neighbors";
import { prunePrefetchQueueByAreaKey, type PrefetchQueueItem } from "./worldmap-prefetch-queue";
import { resolveUrlChangedListenerLifecycle } from "./worldmap-lifecycle-policy";
import {
  disposeWorldmapStoreBridge,
  registerWorldmapStoreBridge,
  syncWorldmapStoreBridgeState,
  type WorldmapStoreState,
} from "./worldmap-store-bridge";
import { createWorldmapTerrainFingerprint } from "./worldmap-terrain-fingerprint";
import { resolveWarpTravelDirectionalPrefetchPlan } from "./warp-travel-directional-prefetch";
import { drainWarpTravelPrefetchQueue } from "./warp-travel-prefetch-drain";
import { enqueueWarpTravelPrefetch } from "./warp-travel-prefetch-enqueue";
import { resolveWarpTravelVisibleChunkDecision } from "./warp-travel-chunk-runtime";
import { finalizeWarpTravelChunkSwitch } from "./warp-travel-chunk-switch-commit";
import { resolveSameChunkRefreshCommit } from "./worldmap-same-chunk-refresh-commit";
import { WarpTravel, type WarpTravelLifecycleAdapter } from "./warp-travel";
import { startWorldmapEntryReadiness } from "./worldmap-entry-readiness";
import { resolveWorldmapChunkHysteresis } from "./worldmap-chunk-hysteresis-policy";
import {
  prepareWorldmapChunkPresentation,
  prewarmWorldmapChunkPresentation,
  type WorldmapChunkPresentationTimeoutInfo,
} from "./worldmap-chunk-presentation";
import {
  resolveWorldmapChunkFromHexPosition,
  resolveWorldmapChunkFromWorldPosition,
} from "./worldmap-chunk-selection-policy";
import { createWorldmapChunkRecoveryProgress } from "./worldmap-chunk-recovery-progress";
import { computeTerrainCacheEvictions } from "./worldmap-terrain-cache-eviction";
import { snapshotExploredTilesRegion, lookupSnapshotBiome } from "./explored-tiles-snapshot";
import { subscribeWorldmapTileChanges } from "./worldmap-exploration-projection";
import { resolveWorldmapCameraGroundBounds } from "./worldmap-camera-ground-bounds";
import { createTerrainCacheGeneration, isTerrainCacheStale } from "./terrain-cache-generation";
import {
  bindWorldmapTerrainEcologyRefresh,
  collectWorldmapTerrainEcologyAnchors,
} from "./worldmap-terrain-ecology-refresh-runtime";
import { takeShownTiles, WorldmapTerrainContent, type TerrainCellFacts } from "./worldmap-terrain-content";
import { presentResult } from "@/three/presented-results";
import {
  WORLDMAP_CAMERA_ZOOM,
  resolveWorldmapCameraFieldOfViewDegrees,
  resolveWorldmapCameraPitchRadians,
} from "./worldmap-camera-view-profile";
import { formatWorldmapChunkWarning, type WorldmapChunkTraceEvent } from "./worldmap-chunk-trace";
import {
  applyWorldmapTerrainPresentation,
  applyWorldmapVisualTerrainPage,
  composeWorldmapTerrainPresentations,
  createWorldmapTerrainPresentationState,
  getPrioritizedWorldmapTerrainPresentations,
  partitionPreparedTerrainIntoVisualPages,
  resolveWorldmapVisualTerrainPageKeyForHex,
  resolveWorldmapVisualTerrainWindow,
  type WorldmapTerrainCellRef,
  type WorldmapTerrainComposite,
  type WorldmapTerrainPresentation,
  type WorldmapTerrainPresentationKind,
  type WorldmapTerrainPresentationRuntimeState,
  type WorldmapTerrainSourceCellRef,
  type WorldmapVisualTerrainWindow,
} from "./worldmap-terrain-presentation-runtime";

/**
 * A desktop order preview's order, as the player read it: the army, the tile, and the order's verb and cost there, or
 * the reason the rules refused it there.
 */
type PreviewedOrder = { army: ID; hex: HexPosition; tip: OrderTip };

interface PreparedTerrainChunk {
  chunkKey: string;
  startRow: number;
  startCol: number;
  bounds: { box: Box3; sphere: Sphere };
  expectedExploredTerrainInstances: number;
  terrainFingerprint: string;
  terrainCells: WorldmapTerrainSourceCellRef[];
}

type PreparedWorldmapChunkRuntime = Awaited<ReturnType<typeof prepareWarpTravelChunk<PreparedTerrainChunk>>>;

interface WorldmapLocalBounds {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

type WorldmapTerrainPresentationEntry = WorldmapTerrainPresentation<PreparedTerrainChunk["bounds"]>;
type WorldmapTerrainPresentationState = WorldmapTerrainPresentationRuntimeState<PreparedTerrainChunk["bounds"]>;
type WorldmapTerrainPresentationComposite = WorldmapTerrainComposite<PreparedTerrainChunk["bounds"]>;

interface WorldmapChunkSwitchTerrainShellInput {
  chunkKey: string;
  startCol: number;
  startRow: number;
  transitionToken: number;
}

interface WorldmapVisualTerrainPageBuildRequest {
  generation: number;
  pageKey: string;
  priority: "critical" | "visible";
  revision: number;
  preserveCoverageAuthority?: boolean;
  transitionToken?: number;
}

interface WorldmapVisibleChunkUpdateOptions {
  reason: "default" | "shortcut";
  triggerReason: string;
}

interface WorldmapManagerCatchUpOptions {
  force?: boolean;
  transitionToken?: number;
  triggerReason: string;
}

type TerrainCompositeCommitMode = "atomic" | "ambient";

interface WorldmapManagerChunkRecoveryInput {
  chunkKey: string;
  transitionToken: number;
}

interface CriticalManagerStallRecoveryResolver {
  resolveRecoveryInput: () => WorldmapManagerChunkRecoveryInput;
  getRecoveryDetails: () => Record<string, unknown>;
  shouldScheduleRecoveryRefresh: () => boolean;
}

/** The explorer or structure an action targets on a hex; null when the hex holds neither. */
const actorOnHex = (entity: { army?: { id: ID }; structure?: { id: ID } }) => {
  if (entity.army) return { type: ActorType.Explorer, id: entity.army.id };
  if (entity.structure) return { type: ActorType.Structure, id: entity.structure.id };
  return null;
};

// The entry's models took up to ~3 s to prepare on a phone stand-in (CPU 4×); a slower phone keeps headroom before the
// doorway gives up waiting for them.
const ENTRY_MODELS_WAIT_MS = 10_000;
const MAP_SUN_SHADOW_STRENGTH = 1.25;
const SCREEN_CORNERS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;
const LAND_RING_REACH = { least: 12, most: 60 };
const EXPLORE_PREWARM_STEP_GAP_MS = 200;
/** A tile the selected army's routes never reached: out of reach, as the planner says of a target beyond its step. */
const BEYOND_REACH = { reason: "too-far" } as const satisfies OrderRefusal;
const SHORTCUT_NAVIGATION_DURATION_SECONDS = 0;
const WORLDMAP_CHUNK_PHASE_TIMEOUT_MS = 12_000;
// Give an exact preparation that is already finishing one render opportunity
// without adding visible latency before the terrain shell fallback starts.
const WORLDMAP_EXACT_TERRAIN_JOIN_BUDGET_MS = 16;
const WORLDMAP_CHUNK_RECOVERY_COOLDOWN_MS = 2_000;
function isSameWorldSpatialHex(hex: WorldSpatialHex | undefined, contract: { x: number; y: number }): boolean {
  return hex !== undefined && hex.col === contract.x && hex.row === contract.y;
}

/** How many leaderboard leaders keep their name tags in the mid zoom band. */

/** One minimap zoom click moves the camera by two wheel notches. */
const MINIMAP_ZOOM_STEP_DELTA = 240;

const WORLDMAP_CHUNK_POLICY = createWorldmapChunkPolicy(WORLD_CHUNK_CONFIG);
type DirectionalPrefetchAnchor = {
  forwardChunkKey: string;
  movementAxis: "x" | "z";
  movementSign: -1 | 1;
};
type WorldmapCameraTransitionStatus = "idle" | "transitioning";
interface WorldmapUrlLocationMoveOptions {
  requestRefresh?: boolean;
}
let worldmapInteractionDebugInstanceCounter = 0;
let worldmapInteractionOwnerInstanceId: number | null = null;

type WorldmapWarpTravelPhase = "initial" | "resume";

type OwnSelection = { kind: "army" | "supply-post" | "structure"; id: ID };

function allocateWorldmapInteractionDebugInstanceId(): number {
  worldmapInteractionDebugInstanceCounter += 1;
  return worldmapInteractionDebugInstanceCounter;
}

function resolveExploreClientLatencyPhase(stage: string | undefined): ClientActionLatencyPhase | undefined {
  if (stage === "explore_calls_built") return "calls_built";
  if (stage === "explore_sign_send_started") return "sign_send_started";
  return undefined;
}

/** A scene hex as the contract hex action paths and selections name. */
const contractHexOf = (sceneHex: HexPosition): HexPosition => {
  const contract = Position.fromNormalized({ x: sceneHex.col, y: sceneHex.row }).getContract();
  return { col: contract.x, row: contract.y };
};

export default class WorldmapScene extends WarpTravel {
  private readonly interactionDebugInstanceId = allocateWorldmapInteractionDebugInstanceId();
  // Single source of truth for chunk geometry to avoid drift across fetch/render/visibility.
  private readonly chunkGeometry = {
    size: WORLDMAP_CHUNK_POLICY.chunkSize,
    renderSize: WORLDMAP_CHUNK_POLICY.renderSize,
    overlap: 0,
  };
  private chunkSize = this.chunkGeometry.size;
  private chunkSwitchPadding = WORLDMAP_CHUNK_POLICY.switchPadding;
  private lastChunkSwitchPosition?: Vector3;
  private lastChunkSwitchMovement: { x: number; z: number } | null = null;
  private hasChunkSwitchAnchor: boolean = false;
  private currentChunkBounds?: { box: Box3; sphere: Sphere };
  private readonly prefetchedAhead: string[] = [];
  private readonly maxPrefetchedAhead = WORLDMAP_CHUNK_POLICY.prefetch.maxAhead;
  private directionalPresentationChunkKeys: Set<string> = new Set();
  private activeDirectionalPresentationPrewarms: Set<string> = new Set();
  private readonly exactTerrainPreparations =
    new WorldmapExactTerrainPreparationRuntime<PreparedWorldmapChunkRuntime>();
  private visualTerrainPresentationState: WorldmapTerrainPresentationState = createWorldmapTerrainPresentationState();
  private visualTerrainRetentionTimeout: number | null = null;
  private visualTerrainGeneration = 0;
  private visualTerrainWindow: WorldmapVisualTerrainWindow | null = null;
  private visualTerrainWindowPageKeys: Set<string> = new Set();
  private terrainPresentationPromise: Promise<void> = Promise.resolve();
  private readonly chunkWorkQueue = new FrameBudgetWorkQueue({
    isLoading: () => !this.hasInitialized || !!this.arrival,
  });
  private queuedVisualTerrainBuildPageKeys: Map<string, number> = new Map();
  private activeVisualTerrainBuildPageKeys: Map<string, WorldmapVisualTerrainPageBuildRequest> = new Map();
  private readonly visualTerrainPageRevisions = new Map<string, number>();
  private readonly liveTilePageRebuilds = new Map<string, Promise<void>>();
  private pendingVisualTerrainCompositeCommit: Promise<WorldmapTerrainPresentationComposite | null> | null = null;
  private readonly terrainContent = new WorldmapTerrainContent();
  private prefetchQueue: PrefetchQueueItem[] = [];
  private directionalPrefetchAreaKeys: Set<string> = new Set();
  private queuedPrefetchAreaKeys: Set<string> = new Set();
  private activePrefetches = 0;
  private readonly maxConcurrentPrefetches = WORLDMAP_CHUNK_POLICY.prefetch.maxConcurrent;
  private wheelHandler: ((event: WheelEvent) => void) | null = null;
  /** Where the wheel last turned, which its zoom goes toward while it eases. */
  private zoomCursor: Vector2 | null = null;
  private zoomInputTarget: HTMLElement | null = null;
  private readonly zoomCoordinator = new WorldmapZoomCoordinator({
    initialDistance: this.getCurrentCameraDistance(),
    minDistance: WORLDMAP_CAMERA_ZOOM.minDistance,
    maxDistance: WORLDMAP_CAMERA_ZOOM.maxDistance,
  });
  private zoomRefreshPlannerState = createWorldmapZoomRefreshPlannerState();
  private readonly worldmapCameraViewListeners: Set<(view: CameraView) => void> = new Set();
  private readonly worldmapCameraTransitionListeners: Set<(status: WorldmapCameraTransitionStatus) => void> = new Set();
  private lastPublishedStableCameraView = this.zoomCoordinator.getSnapshot().stableBand;
  private lastPublishedZoomStatus: WorldmapCameraTransitionStatus = "idle";
  private renderChunkSize = this.chunkGeometry.renderSize;

  private totalStructures: number = 0;

  private currentChunk: string = "null";
  private chunkTransitionRuntimeState = createWorldmapChunkTransitionRuntimeState();
  private chunkRefreshRuntimeState = createWorldmapChunkRefreshRuntimeState();
  private pendingChunkRefreshForce = false;
  private readonly pendingChunkRefreshReasons = new Set<WorldmapForceRefreshReason>();
  private pendingChunkRefreshUiReason: "default" | "shortcut" = "default";
  private isShortcutArmySelectionInFlight = false;
  private lastControlsCameraDistance: number | null = null;
  private readonly zoomForceRefreshDistanceThreshold = 0.75;
  private terrainVisibilityHealthMonitor!: WorldmapTerrainVisibilityHealthMonitor;
  private readonly minCachedTerrainCoverageFraction = 0.08;
  private readonly minCachedExploredRetentionFraction = 0.6;
  private readonly minExpectedExploredForCacheValidation = 48;
  private readonly chunkRowsAhead = WORLDMAP_CHUNK_POLICY.pin.rowsAhead;
  private readonly chunkRowsBehind = WORLDMAP_CHUNK_POLICY.pin.rowsBehind;
  private readonly chunkColsEachSide = WORLDMAP_CHUNK_POLICY.pin.colsEachSide;
  private hydratedRefreshQueueState = createWorldmapHydratedRefreshQueueState();
  private skipNextInitialSetupUrlRefresh = false;
  private hydratedRefreshSuppressionAreaKeys: Set<string> = new Set();
  private cameraPositionScratch: Vector3 = new Vector3();
  private cameraDirectionScratch: Vector3 = new Vector3();
  private cameraGroundIntersectionScratch: Vector3 = new Vector3();
  private interactiveHexWindowKey: string | null = null;

  private armyManager!: ArmyManager;
  private mapPlates!: MapPlateLayer;
  private readonly terrainMovementInteractionBuffer: TerrainMovementInteraction[] = [];
  private latestRenderVisualProfile?: RenderVisualProfile;
  private pendingArmyMovementVisualLifecycleDisposers: Map<ID, () => void> = new Map();
  private pendingExploreLatencyActions: Map<ID, { actionId: string; targetKey: string }> = new Map();
  /** Explored tiles, by contract key, waiting for a presented terrain to draw them, with the explores that revealed them. */
  private readonly exploredTilesAwaitingPresentation = new Map<string, string[]>();
  private get hydratedChunkRefreshes(): Set<string> {
    return this.hydratedRefreshQueueState.queuedChunkKeys;
  }

  private set hydratedChunkRefreshes(value: Set<string>) {
    this.hydratedRefreshQueueState.queuedChunkKeys = value;
  }

  private get hydratedRefreshScheduled(): boolean {
    return this.hydratedRefreshQueueState.isScheduled;
  }

  private set hydratedRefreshScheduled(value: boolean) {
    this.hydratedRefreshQueueState.isScheduled = value;
  }

  private get chunkRefreshTimeout(): number | null {
    return this.chunkRefreshRuntimeState.timeoutId;
  }

  private set chunkRefreshTimeout(value: number | null) {
    this.chunkRefreshRuntimeState.timeoutId = value;
  }

  private get chunkRefreshDeadlineAtMs(): number | null {
    return this.chunkRefreshRuntimeState.deadlineAtMs;
  }

  private set chunkRefreshDeadlineAtMs(value: number | null) {
    this.chunkRefreshRuntimeState.deadlineAtMs = value;
  }

  private get chunkRefreshRequestToken(): number {
    return this.chunkRefreshRuntimeState.requestToken;
  }

  private set chunkRefreshRequestToken(value: number) {
    this.chunkRefreshRuntimeState.requestToken = value;
  }

  private get chunkRefreshAppliedToken(): number {
    return this.chunkRefreshRuntimeState.appliedToken;
  }

  private set chunkRefreshAppliedToken(value: number) {
    this.chunkRefreshRuntimeState.appliedToken = value;
  }

  private get chunkRefreshRunning(): boolean {
    return this.chunkRefreshRuntimeState.running;
  }

  private set chunkRefreshRunning(value: boolean) {
    this.chunkRefreshRuntimeState.running = value;
  }

  private get chunkRefreshRerunRequested(): boolean {
    return this.chunkRefreshRuntimeState.rerunRequested;
  }

  private set chunkRefreshRerunRequested(value: boolean) {
    this.chunkRefreshRuntimeState.rerunRequested = value;
  }

  private get globalChunkSwitchPromise(): Promise<void> | null {
    return this.chunkTransitionRuntimeState.activePromise;
  }

  private set globalChunkSwitchPromise(value: Promise<void> | null) {
    this.chunkTransitionRuntimeState.activePromise = value;
  }

  private get isChunkTransitioning(): boolean {
    return this.chunkTransitionRuntimeState.isTransitioning;
  }

  private set isChunkTransitioning(value: boolean) {
    this.chunkTransitionRuntimeState.isTransitioning = value;
  }

  private handleTransactionProgress?: (...args: any[]) => void;
  private readonly cameraTargetHexUpdateIntervalMs = 100;
  private armySelectionRecoveryInFlight: Set<ID> = new Set();
  private structureManager!: StructureManager;
  private worldSpatialProjection!: WorldSpatialProjection;
  private unsubscribeWorldSpatialProjection?: () => void;
  private unbindMapSelection?: () => void;
  private exploredTiles: Map<number, Map<number, BiomeType>> = new Map();
  private proceduralTerrain!: WorldmapProceduralTerrain;
  private strategicMarkers!: StrategicMarkerLayer;
  // normalized positions and if they are allied or not

  // Battle direction manager for tracking attacker/defender relationships
  private battleDirectionManager!: BattleDirectionManager;

  private selectedHexManager!: SelectedHexManager;
  private gridCursor: { x: number; z: number } | null = null;
  private quickAttackTile: HexPosition | null = null;
  /** The tile the order at hand goes to (markOrderTarget), apart from the pointer's own hover ring. */
  private orderTargetRing!: HoverHexManager;
  private ownershipRings!: OwnershipRingLayer;
  private interactionAdapter!: ReturnType<typeof createWorldmapInteractionAdapter>;
  private updateCameraTargetHexThrottled?: ReturnType<typeof throttle>;
  private readonly handleTerrainViewportResize = () => {
    // Renderer resize listeners update projection matrices during the same event dispatch.
    queueMicrotask(() => this.refreshVisualTerrainWindowThrottled?.());
  };
  private refreshVisualTerrainWindowThrottled?: ReturnType<typeof throttle>;
  private updateCameraTargetHex = () => {
    const normalizedHex = this.getCameraTargetHex();
    const contractHex = Position.fromNormalized({ x: normalizedHex.col, y: normalizedHex.row }).getContract();
    const camera = { col: Number(contractHex.x), row: Number(contractHex.y) };
    useUIStore.getState().setCameraTargetHex(camera);
    publishMapSelection({ camera, layer: useUIStore.getState().mapLayer });
    this.publishSelectedHexOnScreen();
  };

  /** Where the screen draws the selected hex, as the selection report carries it (observability/map-selection). */
  private publishSelectedHexOnScreen(): void {
    const hex = useUIStore.getState().selectedHex;
    const tile = hex && Position.fromContract({ x: hex.col, y: hex.row }).getNormalized();
    publishMapSelection({ hexOnScreen: tile ? projectHexToScreen({ col: tile.x, row: tile.y }, this.camera) : null });
  }
  private litHexes: HexPosition[] = [];
  private minimapCameraMoveTarget: Position | null = null;
  private minimapCameraMoveThrottled?: ReturnType<typeof throttle>;
  private minimapCameraMoveHandler = (event: Event) => {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return;
    const detail = (event as CustomEvent<Position>).detail;
    if (!(detail instanceof Position)) return;
    this.minimapCameraMoveTarget = detail;
    this.minimapCameraMoveThrottled?.();
  };
  private armySelectRequestHandler = () => {
    if (this.sceneManager.getCurrentScene() === SceneName.WorldMap) this.selectAwaitedArmy();
  };
  private layerViewRequestHandler = (event: Event) => {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return;
    void this.viewThroughSpire(
      contractHexOf(this.getCameraTargetHex()),
      (event as CustomEvent<LayerViewRequest>).detail,
    );
  };
  /** The dive under way, if any: the map's exit ends it, as does a newer writer of the camera (a newer view's dive too). */
  private spireDive: { dive: SpireDive; to: { col: number; row: number } } | null = null;
  private arrival?: {
    painting?: string;
    refresh?: boolean;
    ready: boolean;
    drawn: () => void;
    failed: (error: unknown) => void;
  };

  /** Shown, the map takes the army selection asked while another view was showing, and an open deploy order. */
  public override activateInputSurface(): void {
    super.activateInputSurface();
    this.tellCameraView();
    this.selectAwaitedArmy();
    if (this.isFrontierHud()) this.showAwaitedDeployOrder();
  }

  /** The deploy sheet opened before the map was shown: its order, shown once the map's first frames have settled. */
  private showAwaitedDeployOrder(): void {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (this.sceneManager.getCurrentScene() === SceneName.WorldMap) this.showDeployOrder(deployShownOnMap());
      }),
    );
  }

  private placeViewRequestHandler = (event: Event) => {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return;
    this.showPlaces((event as CustomEvent<PlaceViewRequest>).detail);
  };

  private showPlaces({ places, staysWhenInSight }: PlaceViewRequest): void {
    requestFrameOrTimeout(() => {
      if (staysWhenInSight && !places.some((place) => this.isCoveredOrOffScreen(place))) return;
      void this.frameOnOpenMap(
        places.map(({ col, row }) => Position.fromContract({ x: col, y: row })),
        "show",
      );
    });
  }

  private isCoveredOrOffScreen(place: HexPosition): boolean {
    const area = openMapArea({ width: window.innerWidth, height: window.innerHeight });
    return needsReframing([projectHexToScreen(sceneHexOf(place), this.camera)], area);
  }

  private selectAwaitedArmy(): void {
    const request = takeArmySelectRequest();
    if (request) void this.selectRequestedArmy(request);
  }
  private orderRequestHandler = (event: Event) => {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return;
    if (!canIssueOrders()) return;
    const tile = readOrderRequest(event);
    if (tile) this.actAtHex(tile);
  };
  private keyboardOpenedOff: (() => void) | null = null;
  private deployOnMapHandler = (event: Event) => {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap || !this.isFrontierHud()) return;
    this.showDeployOrder(readDeployOnMap(event));
  };
  private minimapZoomHandler = (event: Event) => {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return;
    const detail = (event as CustomEvent<{ zoomOut: boolean }>).detail;
    if (!detail) return;
    this.applyDirectionalZoomIntent(detail.zoomOut);
  };
  private tellCameraView(): void {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap || this.cameraOwnedByFlight) return;
    publishCameraView(this.controls.target, this.getCurrentCameraDistance());
  }

  private handleWorldmapControlsChange = () => {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return;
    // The flight tween is leaving this scene: no target-hex, terrain-window or chunk-refresh churn on its way out.
    if (this.cameraOwnedByFlight) return;
    // The minimap follows the camera in this same frame.
    this.tellCameraView();
    // The line follows its tile across the screen.
    this.pointerOrderTip.refresh();
    this.updateCameraTargetHexThrottled?.();
    this.refreshVisualTerrainWindowThrottled?.();

    const nextCameraDistance = this.getCurrentCameraDistance();
    const refreshPlan = planWorldmapZoomRefresh(this.zoomRefreshPlannerState, {
      distanceChanged:
        this.lastControlsCameraDistance === null ||
        Math.abs(this.lastControlsCameraDistance - nextCameraDistance) > 0.01,
      shouldForceRefresh: shouldForceChunkRefreshForZoomDistanceChange({
        previousDistance: this.lastControlsCameraDistance,
        nextDistance: nextCameraDistance,
        threshold: this.zoomForceRefreshDistanceThreshold,
      }),
      status: this.zoomCoordinator.getSnapshot().status,
    });
    traceFlightPlanner({
      distance: nextCameraDistance.toFixed(2),
      distanceChanged:
        this.lastControlsCameraDistance === null || this.lastControlsCameraDistance !== nextCameraDistance,
      status: this.zoomCoordinator.getSnapshot().status,
      immediate: refreshPlan.immediateLevel,
      pending: refreshPlan.nextState.pendingLevel,
    });
    this.zoomRefreshPlannerState = refreshPlan.nextState;
    this.lastControlsCameraDistance = nextCameraDistance;

    if (refreshPlan.immediateLevel !== "none") {
      this.requestChunkRefresh(refreshPlan.immediateLevel === "forced");
    }
  };
  private isUrlChangedListenerAttached = false;
  private readonly urlChangedHandler = () => {
    // A flight into the local view keeps the selection; a jump within the map clears it.
    if (parsePlayRoute(window.location)?.scene === "hex") return;
    this.clearSelection();
  };
  private previouslyHoveredHex: HexPosition | null = null;
  /** A hold (or a tap on a refused tile) put up a tile's facts, which the next tap takes down. */
  private tileFacts: AbortController | null = null;
  private lastHoverReconciliation: WorldmapHoverReconciliationSnapshot | null = null;

  // Performance simulation helper
  private perfSimulation: WorldmapPerfSimulation | null = null;
  private landShown = false;
  private readonly underMist = new Map<number, BiomeType | null>();
  private endingLand: EndingLand = "hidden";
  private landRing: LandRevealRing | null = null;
  private endingLandIsReady = false;
  private exploredTilesGeneration = createTerrainCacheGeneration();
  private preparedTerrainCache = new Map<string, PreparedTerrainChunk & { generation: number }>();
  private preparedTerrainCacheOrder: string[] = [];
  private readonly maxPreparedTerrainCacheSize = WORLDMAP_CHUNK_POLICY.cache.recommendedMinSize;
  private pinnedChunkKeys: Set<string> = new Set();
  private updateHexagonGridPromise: Promise<void> | null = null;
  private currentHexGridTask: symbol | null = null;
  private readonly terrainWorkUnitBudgetMs = 5.5;
  private readonly hexGridMinBatch = 120;
  private readonly hexGridMaxBatch = 900;
  private cancelHexGridComputation?: () => void;

  // Global chunk switching coordination
  private chunkTransitionToken = 0;
  private terrainTimeoutRecoveryAuthority: {
    timedOutTransitionToken: number;
    recoveryTransitionToken: number;
  } | null = null;
  private actionPathsTransitionToken: number | null = null;
  /** Why each tile the selected army's rules looked at offers no order; set with its paths (updateEntityActionPaths). */
  private orderRefusals: Map<string, OrderRefusal> = new Map();
  /** The order the open order preview names, while one is open. */
  private previewedOrder: PreviewedOrder | null = null;
  /**
   * Frontier's deploy order shown on the map while its sheet is open (showDeployOnMap), and whether the map selected the
   * realm for it: a selection the sheet made goes with the sheet.
   */
  private deployShown: { order: NonNullable<DeployOnMap>; selectedForIt: boolean } | null = null;
  private readonly mapDrawing = mapLabelDrawing(getGameModeId());
  /** The line under the pointer: the order a right-click sends at its tile, or why none. */
  private readonly pointerOrderTip = new PointerOrderTip(
    this.mapDrawing.style,
    (hex) => this.placeOrderTip(hex),
    () => this.mapPlates.placeOrderLine(null),
    (hex, line) => this.placeLineAt(hex, line),
  );
  private readonly stopFollowingFights = [
    useFoeBlockStore.subscribe(({ block }, previous) => {
      this.pointerOrderTip.refresh();
      if (!block || block === previous.block || hudLayoutNow() !== "phone") return;
      const own = this.getArmyDisplayPosition(block.ownId);
      const foe = this.getArmyDisplayPosition(block.foeId) ?? this.getStructureHexPosition(block.foeId);
      if (own && foe) this.showPlaces({ places: [contractHexOf(own), contractHexOf(foe)], staysWhenInSight: false });
    }),
    useFightHoldStore.subscribe(() => this.pointerOrderTip.refresh()),
  ];
  private readonly selectedArmyOrders = new SelectedArmyOrders({
    reach: (entityId) =>
      findArmyReach(requireActiveGameClient(), {
        explorerId: entityId,
        currentDefaultTick: getBlockTimestamp().currentDefaultTick,
      }),
    isBusy: (entityId) => this.hasOrderInFlight(entityId),
    offerOrders: (entityId, playerAddress) => this.offerSelectedArmyOrders(entityId, playerAddress),
  });
  private isApplyingLocalActionPathUpdate = false;
  private isSceneExitInteractionResetInProgress = false;
  private chunkRecoveryTimeout: number | null = null;
  private lastChunkRecoveryAtMs = 0;
  private readonly chunkRecoveryProgress = createWorldmapChunkRecoveryProgress();

  // Label groups
  private spireManager!: SpireManager;
  /** The block second the veil's nearness was last asked at. */
  private veilCheckedAt = -1;
  private expeditionGridOf: { gameId: number; rules: ExpeditionRules | null } | null = null;
  private mapSiteManager!: MapSiteManager;
  private deepArenaManager!: DeepArenaManager;

  private renderedMapLayer?: boolean;
  private layerRevision = 0;
  private storeSubscriptions: Array<() => void> = [];

  game: SetupResult;

  private pinnedRenderAreas: Set<string> = new Set();

  private fxManager!: FXManager;
  private explorePrewarmCancelled = false;
  private explorePrewarmHandle: number | null = null;
  private combatPresentationRuntime!: WorldmapCombatPresentation;
  private fightsAreDrawn = true;
  private armyIndex: number = 0;
  private selectableArmies: SelectableArmy[] = [];
  private structureIndex: number = 0;
  /** Set once the first world-map pass is drawn: from then on drawn positions depend on the floating origin. */
  private worldOriginLocked = false;
  private playerStructures: Structure[] = [];

  // Hover-based label expansion manager
  private hoverLabelManager!: HoverLabelManager;

  private worldUpdateUnsubscribes: Array<() => void> = [];
  private visibilityChangeHandler?: () => void;
  private currentHoverLabelHex: HexPosition | null = null;
  private hoverLabelRecovery!: WorldmapHoverLabelRecovery;

  constructor(
    gameContext: SetupResult,
    raycaster: Raycaster,
    controls: MapControls,
    mouse: Vector2,
    sceneManager: SceneManager,
    private readonly compilePipelines: PipelineCompiler = async () => {},
  ) {
    super(SceneName.WorldMap, controls, gameContext, mouse, raycaster, sceneManager);

    this.game = gameContext;
    this.logWorldmapSceneConstruction();
    this.initializeWorldmapSceneServices();
    this.bindTransactionFailureLifecycle(gameContext);
    this.initializeWorldmapManagers();
    this.configureWorldmapRecoveryLifecycle();
    this.initializeWorldmapSupportManagers();
    this.bindWorldSpatialProjectionLifecycle();
    this.bindWorldmapCameraViewLifecycle();
    this.registerWorldUpdateSubscriptions();
    this.initializeWorldmapInteractionRuntime();
    this.bindWorldmapSceneUiLifecycle();
    this.registerWorldmapShortcuts();
  }

  public override setInputSurface(surface: HTMLElement): void {
    super.setInputSurface(surface);
    this.detachWorldmapZoomInput();
    this.attachWorldmapZoomInput();
  }

  public override getTerrainSurface(): TerrainSurface {
    return this.groundSurface;
  }

  private readonly groundSurface: TerrainSurface = {
    sampleSurface: (x, z) => this.proceduralTerrain.sampleSurface(x, z),
    sampleHeight: () => TERRAIN_GROUND_HEIGHT,
  };

  public override getGroundLights(): GroundLights {
    return this.proceduralTerrain.groundLights;
  }

  private logWorldmapSceneConstruction(): void {
    this.logInteractionDebug("scene_instance_created", {
      sceneName: SceneName.WorldMap,
      existingStoreSubscriptionCount: this.storeSubscriptions.length,
    });
    this.traceChunk("scene_created", {
      sceneName: SceneName.WorldMap,
      existingStoreSubscriptionCount: this.storeSubscriptions.length,
    });
  }

  /** The whole-world biome surface is the worldmap's ground; the shared navy plane would hide it. */
  protected override shouldCreateGroundMesh(): boolean {
    return false;
  }

  private initializeWorldmapSceneServices(): void {
    this.fxManager = new FXManager(() => this.mapPlates.platesOnScreen());
    this.proceduralTerrain = new WorldmapProceduralTerrain({
      compilePipelines: this.compilePipelines,
      scene: this.scene,
    });
    this.refreshTerrainPropOccupancy();
    this.scene.add(this.proceduralTerrain.object3d);
    this.strategicMarkers = new StrategicMarkerLayer();
    this.scene.add(this.strategicMarkers.object3d);
    void this.proceduralTerrain.loadProps().catch((error) => {
      console.warn("[WorldMap] Optional procedural terrain props failed to load", error);
    });

    if (this.GUIFolder) {
      this.GUIFolder.add(this, "moveCameraToURLLocation");
      this.perfSimulation = new WorldmapPerfSimulation({
        guiFolder: this.GUIFolder,
        getLandShown: () => this.landShown,
        setLandShown: (value: boolean) => {
          this.landShown = value;
          this.proceduralTerrain.setLandLifted(value);
        },
        getRenderChunkSize: () => this.renderChunkSize,
        requestChunkRefresh: (force: boolean) => this.requestChunkRefresh(force),
      });
      this.perfSimulation.setupPerformanceSimulationGUI();
    }
  }

  private bindTransactionFailureLifecycle(gameContext: SetupResult): void {
    this.handleTransactionProgress = (payload: { stage?: string; type?: string; explorerId?: number | string }) => {
      if (payload?.type !== "explore") return;

      if (payload.explorerId === undefined) return;
      const explorerId = safeInteger(payload.explorerId);
      if (explorerId <= 0) return;

      const phase = resolveExploreClientLatencyPhase(payload.stage);
      const pendingAction = this.pendingExploreLatencyActions.get(explorerId);
      if (phase && pendingAction) recordClientActionPhase(pendingAction.actionId, phase);
    };

    gameContext.network?.provider?.on("transactionProgress", this.handleTransactionProgress);
  }

  override applyRenderVisualProfile(features: RenderVisualProfile): void {
    super.applyRenderVisualProfile(features);
    this.latestRenderVisualProfile = features;
    this.applyWorldmapVisualLimits(features);
  }

  private applyWorldmapVisualLimits(features: RenderVisualProfile): void {
    this.visibilityManager?.setAnimationMaxDistance(features.animationCullDistance);
    this.structureManager?.setAnimationCullDistance(features.animationCullDistance);
  }

  private initializeWorldmapManagers(): void {
    this.worldSpatialProjection = requireActiveGameSyncRuntime().requireWorldSpatialProjection();
    this.unbindMapSelection = bindMapSelection(this.worldSpatialProjection);
    this.mapPlates = new MapPlateLayer(this.mapDrawing);

    this.armyManager = new ArmyManager(
      this.scene,
      this.renderChunkSize,
      this.worldSpatialProjection,
      this.mapPlates.createScope("army"),
      this.fxManager,
      this,
      this.game,
      this.visibilityManager,
      this.chunkSize,
      this.chunkWorkQueue,
      this.compilePipelines,
    );
    this.mapPlates.followMoves(
      (entityId) => this.armyManager.isArmyMoving(entityId) || this.combatPresentationRuntime.isInAFight(entityId),
    );
    this.combatPresentationRuntime = new WorldmapCombatPresentation({
      armyManager: this.armyManager,
      showBlow: (blow) => this.fightsAreDrawn && this.playBlow(blow),
      getArmyDisplayPosition: (entityId) => this.getArmyDisplayPosition(entityId),
      getStructureHexPosition: (entityId) => this.getStructureHexPosition(entityId),
      structureFighter: (entityId, foe, fallsInFight, troops) =>
        this.structureManager?.combatFighter(entityId, foe, fallsInFight, troops),
      troopNumbers: {
        placeOf: (entityId) =>
          this.armyManager.troopNumberPlace(entityId) ?? this.structureManager?.troopNumberPlace(entityId),
        fightTells: (entityId, troops, place) => this.tellFightOnPlate(entityId, troops, place),
      },
    });

    installWorldmapDebugHooks(window, {
      testMaterialSharing: () => this.armyManager.logMaterialSharingStats(),
      testTroopDiffFx: (diff?: number) => {
        const targetHex = this.getCameraTargetHex();
        const worldPos = getWorldPositionForHex(targetHex);
        const testDiff = diff ?? (Math.random() > 0.5 ? 1 : -1) * Math.floor(Math.random() * 50 + 1);
        console.log(`[TestTroopDiffFx] Spawning FX at camera target with diff: ${testDiff}`);
        worldPos.y += 3;
        this.fxManager.playTroopDiffFx(0, testDiff, { mine: true, at: worldPos });
      },
    });

    this.structureManager = new StructureManager(
      this.scene,
      this.renderChunkSize,
      this.worldSpatialProjection,
      this.mapPlates.createScope("structure"),
      this,
      this.fxManager,
      this.game,
      this.visibilityManager,
      this.chunkSize,
      this.chunkWorkQueue,
      this.compilePipelines,
    );
    this.spireManager = new SpireManager(
      this.scene,
      this.worldSpatialProjection,
      this.mapPlates.createScope("spire"),
      this.getTerrainSurface(),
      this.compilePipelines,
      ({ row }) => {
        const rules = readExpeditionRules(this.game.store, configManager.getActiveGameId());
        return rules ? expeditionDepth(rules, { y: row }) : 0;
      },
      (hex) => {
        const viewer = accountAddress();
        const { currentBlockTimestamp } = getBlockTimestamp();
        const spire = expeditionSpireAt(
          this.game.store,
          configManager.getActiveGameId(),
          hex,
          currentBlockTimestamp,
          viewer,
        );
        return spire !== undefined && isViewerOwner(spire.realm.owner, viewer);
      },
    );
    this.mapSiteManager = new MapSiteManager(
      this.scene,
      this.camera,
      this.worldSpatialProjection,
      this.game.store,
      this.mapPlates.createScope("deep-site"),
      this.mapPlates.createScope("deep-gate"),
      this.getTerrainSurface(),
      this.compilePipelines,
    );
    this.deepArenaManager = new DeepArenaManager(
      this.scene,
      this.game.store,
      this.getTerrainSurface(),
      this.compilePipelines,
    );
    this.scheduleExploreAssetPrewarm();

    // Bootstrap applyRenderVisualProfile may have run before these managers existed; apply the
    // fixed visual limits now that the managers are available.
    if (this.latestRenderVisualProfile) {
      this.applyWorldmapVisualLimits(this.latestRenderVisualProfile);
    }

    // NOTE: Chunk integration system disabled for performance.
    // The chunk integration adds overhead via lifecycle callbacks on every entity update.
    // Uncomment if you need advanced chunk lifecycle debugging/tracking features.
    // this.initializeChunkIntegration();
  }

  private configureWorldmapRecoveryLifecycle(): void {
    this.visibilityChangeHandler = () => {
      if (document.visibilityState !== "visible") {
        this.combatPresentationRuntime.breakOffFights();
        return;
      }
      this.visibilityManager?.forceUpdate();
      this.requestChunkRefresh(true, "visibility_recovery");
    };
    document.addEventListener("visibilitychange", this.visibilityChangeHandler);
  }

  private initializeWorldmapSupportManagers(): void {
    this.battleDirectionManager = new BattleDirectionManager(
      (entityId: ID, direction: Direction | undefined, role: "attacker" | "defender") =>
        this.armyManager.updateBattleDirection(entityId, direction, role),
      (entityId: ID, direction: Direction | undefined, role: "attacker" | "defender") =>
        this.structureManager.updateBattleDirection(entityId, direction, role),
      (entityId: ID) => this.getArmyDisplayPosition(entityId) || this.getStructureHexPosition(entityId),
    );

    this.hoverLabelManager = new HoverLabelManager(
      {
        army: {
          show: (entityId: ID) => this.armyManager.showLabel(entityId),
          hide: (entityId: ID) => this.armyManager.hideLabel(entityId),
          hideAll: () => this.armyManager.hideAllLabels(),
        },
        structure: {
          show: (entityId: ID) => this.structureManager.showLabel(entityId),
          hide: (entityId: ID) => this.structureManager.hideLabel(entityId),
          hideAll: () => this.structureManager.hideAllLabels(),
        },
      },
      (hexCoords: HexPosition) => this.getHexagonEntity(hexCoords),
    );

    this.terrainVisibilityHealthMonitor = new WorldmapTerrainVisibilityHealthMonitor(
      {},
      {
        isBoxVisible: (box) => this.visibilityManager.isBoxVisible(box),
        getPresentedCellCount: () => this.proceduralTerrain.getPresentedCellCount(),
        requestChunkRefresh: (force, reason) => this.requestChunkRefresh(force, reason),
        waitForRequestedChunkRefresh: (token) => this.waitForRequestedChunkRefresh(token),
        emitTelemetry: (event, payload) => this.emitZoomHardeningTelemetry(event, payload),
      },
    );

    this.hoverLabelRecovery = new WorldmapHoverLabelRecovery({
      getHoverHex: () => this.currentHoverLabelHex,
      isSwitchedOff: () => this.isSwitchedOff,
      reconcileHexHover: (hex) => this.hoverLabelManager.reconcileHexHover(hex),
    });
  }

  private bindWorldSpatialProjectionLifecycle(): void {
    this.seedStrategicMarkers();
    const unsubscribeTiles = subscribeWorldmapTileChanges(
      this.worldSpatialProjection,
      (change, source) => {
        this.applyProjectedTileChange(change, source);
      },
      activeMapLayer,
    );
    const unsubscribeStructures = this.worldSpatialProjection.subscribeStructures((published) => {
      const changes = projectionChangesForLayer(published, activeMapLayer());
      if (changes.length === 0) return;
      this.syncProjectedStructurePathfinding(changes);
      this.reconcileHoverLabelsForProjectionChanges(changes);
      this.syncStructureMarkers(changes);
    });
    const unsubscribeTerrainEcology = bindWorldmapTerrainEcologyRefresh({
      onStructureChanged: (current) => {
        if (current?.entity_id !== undefined) this.refreshStructureMarkersForEntity(safeInteger(current.entity_id));
      },
      projection: this.worldSpatialProjection,
      requestRefresh: () => this.scheduleTerrainEcologyRefresh(),
      store: this.game.store,
    });
    const unsubscribeArmies = this.worldSpatialProjection.subscribeArmies((published) => {
      this.followSelectedArmyLayer(published);
      const changes = projectionChangesForLayer(published, activeMapLayer());
      if (changes.length === 0) return;
      this.syncProjectedArmyPathfinding(changes);
      this.handleProjectedArmyChanges(changes);
      this.syncArmyMarkers(changes);
    });
    const unsubscribeOccupiedTiles = this.worldSpatialProjection.subscribe((published) => {
      const changes = projectionChangesForLayer(published, activeMapLayer());
      if (!changes.length) return;
      if (
        changes.some(
          (change) =>
            change.kind !== "tile" ||
            hasTileOccupier(change.current?.occupierType) !== hasTileOccupier(change.previous?.occupierType),
        )
      )
        this.refreshTerrainPropOccupancy();
      this.refreshSelectedArmyOrders();
    });
    this.unsubscribeWorldSpatialProjection = () => {
      unsubscribeOccupiedTiles();
      unsubscribeTiles();
      unsubscribeStructures();
      unsubscribeTerrainEcology();
      unsubscribeArmies();
    };
  }

  /** The far band's subjects: every structure and army in the world, coloured by owner, from the projection. */
  private seedStrategicMarkers(): void {
    const layer = activeMapLayer();
    this.worldSpatialProjection.getStructures(layer).forEach((structure) => this.writeStructureMarker(structure));
    this.worldSpatialProjection.getArmies(layer).forEach((army) => this.writeArmyMarker(army));
    this.commitStrategicMarkers();
  }

  private syncStructureMarkers(changes: readonly StructureSpatialProjectionChange[]): void {
    changes.forEach(({ previous, current }) => {
      if (current) this.writeStructureMarker(current);
      else if (previous) {
        this.strategicMarkers.removeStructure(previous.entityId);
      }
    });
    this.commitStrategicMarkers();
  }

  private refreshStructureMarkersForEntity(entityId: ID): void {
    const structure = this.worldSpatialProjection.getStructure(entityId);
    if (!structure || structure.hexCoords.alt !== activeMapLayer()) return;
    this.writeStructureMarker(structure);
    this.worldSpatialProjection.getArmies(activeMapLayer()).forEach((army) => {
      if (this.getArmyOwnerStructureId(army.entityId) === entityId) this.writeArmyMarker(army);
    });
    this.commitStrategicMarkers();
  }

  private syncArmyMarkers(changes: readonly ArmySpatialProjectionChange[]): void {
    changes.forEach(({ previous, current }) => {
      if (current) this.writeArmyMarker(current);
      else if (previous) this.strategicMarkers.removeArmy(previous.entityId);
    });
    this.commitStrategicMarkers();
  }

  private writeStructureMarker(structure: StructureSpatialRenderable): void {
    if (structure.clearedSite) {
      this.strategicMarkers.removeStructure(structure.entityId);
      return;
    }
    const facts = this.structureManager.getStructureMarkerFacts(structure.entityId);
    if (!facts) return;
    const position = this.resolveMarkerWorldPosition(structure.hexCoords);
    const color = playerColorManager.getProfileForUnit(facts.isMine, facts.isAlly, facts.ownerAddress).primary;
    this.strategicMarkers.setStructure(structure.entityId, structureMarkerKind(facts), position.x, position.z, color);
  }

  private writeArmyMarker(army: ArmySpatialRenderable): void {
    const ownerAddress = this.getArmyOwnerAddress(army.entityId);
    const position = this.resolveMarkerWorldPosition(army.hexCoords);
    const isMine = ownerAddress !== undefined && isAddressEqualToAccount(ownerAddress);
    const color = playerColorManager.getProfileForUnit(isMine, false, ownerAddress).primary;
    this.strategicMarkers.setArmy(
      army.entityId,
      army.troopTier as StrategicArmyMarkerTier,
      position.x,
      position.z,
      color,
    );
  }

  private resolveMarkerWorldPosition(hexCoords: WorldSpatialHex): Vector3 {
    const normalized = Position.fromContract({ x: hexCoords.col, y: hexCoords.row }).getNormalized();
    return getWorldPositionForHex({ col: normalized.x, row: normalized.y });
  }

  private commitStrategicMarkers(): void {
    this.strategicMarkers.commit();
  }

  private applyProjectedTileChange({ previous, current }: TileSpatialProjectionChange, source?: WorldSpatialHex): void {
    const tile = current ?? previous;
    if (!tile) {
      return;
    }

    const normalized = Position.fromContract({ x: tile.hexCoords.col, y: tile.hexCoords.row }).getNormalized();
    if (!this.isHexInRetainedRenderArea(normalized.x, normalized.y)) {
      return;
    }

    if (!previous && current) {
      const origin = source ? Position.fromContract({ x: source.col, y: source.row }).getNormalized() : undefined;
      this.proceduralTerrain.queueShroudReveal(
        normalized.x,
        normalized.y,
        origin ? { col: origin.x, row: origin.y } : undefined,
      );
    }
    void this.applyProjectedExploredTileChange(normalized.x, normalized.y, current);
    if (current) this.awaitExploredTilePresentation(current.hexCoords);
  }

  private applyProjectedExploredTileChange(
    col: number,
    row: number,
    current: TileSpatialProjectionChange["current"],
  ): Promise<void> {
    if (current) {
      return this.writeExploredTileFromProjection(col, row, requireBiomeTypeFromId(current.biome));
    }

    const rows = this.exploredTiles.get(col);
    rows?.delete(row);
    if (rows?.size === 0) {
      this.exploredTiles.delete(col);
    }
    this.bumpTerrainGenerationForHex(col, row);
    gameWorkerManager.updateExploredTile(col, row, null);
    this.invalidateAllChunkCachesContainingHex(col, row);
    return this.invalidateVisualTerrainPageForLiveTile(col, row);
  }

  private syncProjectedArmyPathfinding(changes: readonly ArmySpatialProjectionChange[]): void {
    changes.forEach(({ previous, current }) => {
      if (previous) {
        const previousHex = Position.fromContract({
          x: previous.hexCoords.col,
          y: previous.hexCoords.row,
        }).getNormalized();
        const stayedAtPreviousHex =
          current?.hexCoords.col === previous.hexCoords.col && current.hexCoords.row === previous.hexCoords.row;
        if (!stayedAtPreviousHex && this.isHexInRetainedRenderArea(previousHex.x, previousHex.y)) {
          gameWorkerManager.updateArmyHex(previousHex.x, previousHex.y, null);
        }
      }

      if (current) {
        const currentHex = Position.fromContract({
          x: current.hexCoords.col,
          y: current.hexCoords.row,
        }).getNormalized();
        if (this.isHexInRetainedRenderArea(currentHex.x, currentHex.y)) {
          gameWorkerManager.updateArmyHex(currentHex.x, currentHex.y, {
            id: current.entityId,
            owner: this.getArmyOwnerAddress(current.entityId),
          });
        }
      }
    });
  }

  private followSelectedArmyLayer(changes: readonly ArmySpatialProjectionChange[]): void {
    void followArmyCrossing({
      changes,
      getSelectedId: () => getLiveWorldmapEntityActions().selectedEntityId,
      getTargetTile: selectedArmyTarget,
      getLayer: activeMapLayer,
      isSceneActive: () => !this.isSwitchedOff,
      isCrossing: (from, to) => isArmyCrossing(this.game.store, configManager.getActiveGameId(), from, to),
      setLayer: (alt) => useUIStore.getState().setMapLayer(alt),
      lookThrough: (from, to) => this.viewThroughSpire(from, to),
      finishMovement: (entityId) => this.disposePendingMovementVisualLifecycle(entityId),
      select: (entityId) => this.onArmySelection(entityId, this.getArmyOwnerAddress(entityId)),
    }).catch((error) => console.error("[WorldmapScene] Failed to follow army crossing", error));
  }

  private readonly darkPassage = new DarkPassage();

  private playArmyPowerUp(entityId: ID): void {
    if (this.isSwitchedOff) return;
    const army = this.worldSpatialProjection.getArmy(entityId);
    if (!army || army.hexCoords.alt !== activeMapLayer()) return;
    this.playPowerUp(this.resolveMarkerWorldPosition(army.hexCoords));
  }

  private followDarkPassage({ entityId, previous, current }: ArmySpatialProjectionChange): void {
    if (this.isSwitchedOff || !previous || useWorldAppearanceStore.getState().reducedMotion) return;
    const from = previous.hexCoords;
    const to = current?.hexCoords;
    if (to && from.col === to.col && from.row === to.row && from.alt === to.alt) return;
    const rules = this.expeditionGrid();
    if (!rules) return;
    if (current) {
      const owner = this.getArmyOwnerAddress(entityId);
      if (owner === undefined || !isAddressEqualToAccount(owner)) return;
    }
    this.darkPassage.move(rules, entityId, from, to, mistAnimationTime.value);
  }

  private showDarkPassage(): void {
    const now = mistAnimationTime.value;
    const event = this.darkPassage.visible(now);
    darkShadow.value.w = 0;
    if (!event) return;
    const army = this.worldSpatialProjection.getArmy(event.army);
    if (!army || useWorldAppearanceStore.getState().reducedMotion) {
      this.darkPassage.cancel(now);
      return;
    }
    const { x, z } = this.resolveMarkerWorldPosition(army.hexCoords);
    const half = (event.end - event.start) / 2;
    darkShadow.value.set(x, z, now - event.start - half, event.kind === "back" ? half : -half);
  }

  private handleProjectedArmyChanges(changes: readonly ArmySpatialProjectionChange[]): void {
    changes.forEach((change) => {
      this.followDarkPassage(change);
      const { entityId, current } = change;
      if (!current) {
        this.disposePendingMovementVisualLifecycle(entityId);
        this.battleDirectionManager.removeEntityFromTracking(entityId);
        return;
      }

      this.recalculateArrowsForEntity(entityId);
      this.recalculateArrowsForEntitiesRelatedTo(entityId);
    });
    this.reconcileHoverLabelsForProjectionChanges(changes);
  }

  /** Data batches only re-resolve the hover when they touch the hovered hex; pointer moves do the rest. */
  private reconcileHoverLabelsForProjectionChanges(
    changes: ReadonlyArray<{ previous?: { hexCoords: WorldSpatialHex }; current?: { hexCoords: WorldSpatialHex } }>,
  ): void {
    const hovered = this.currentHoverLabelHex;
    if (!hovered) return;
    const contract = Position.fromNormalized({ x: hovered.col, y: hovered.row }).getContract();
    const touchesHoveredHex = changes.some(
      ({ previous, current }) =>
        isSameWorldSpatialHex(previous?.hexCoords, contract) || isSameWorldSpatialHex(current?.hexCoords, contract),
    );
    if (touchesHoveredHex) this.reconcileHoverLabels();
  }

  private syncProjectedStructurePathfinding(changes: readonly StructureSpatialProjectionChange[]): void {
    changes.forEach(({ previous, current }) => {
      if (previous) {
        const previousHex = Position.fromContract({
          x: previous.hexCoords.col,
          y: previous.hexCoords.row,
        }).getNormalized();
        const currentStayedAtPreviousHex =
          !current?.clearedSite &&
          current?.hexCoords.col === previous.hexCoords.col &&
          current.hexCoords.row === previous.hexCoords.row;
        if (!currentStayedAtPreviousHex && this.isHexInRetainedRenderArea(previousHex.x, previousHex.y)) {
          gameWorkerManager.updateStructureHex(previousHex.x, previousHex.y, null);
        }
      }

      if (current && !current.clearedSite) {
        const currentHex = Position.fromContract({
          x: current.hexCoords.col,
          y: current.hexCoords.row,
        }).getNormalized();
        if (this.isHexInRetainedRenderArea(currentHex.x, currentHex.y)) {
          gameWorkerManager.updateStructureHex(currentHex.x, currentHex.y, {
            id: current.entityId,
            owner: this.getStructureOwnerAddress(current.entityId),
          });
        }
      }
    });
  }

  private bindWorldmapCameraViewLifecycle(): void {
    this.addCameraViewListener((view: CameraView) => {
      runWithFrameWorkOwner("zoom:interaction-overlays", () => {
        this.interactiveHexManager.setCameraView(view);
        this.highlightHexManager.setCameraView(view);
      });
      runWithFrameWorkOwner("zoom:worldmap-shadows", () => {
        this.configureWorldmapShadows();
      });
      runWithFrameWorkOwner("zoom:content-ladder", () => {
        this.applyContentLadder(resolveWorldmapContentLadder(view));
      });
    });
  }

  /** The band table decides what the scene shows; managers apply their own rows from the same table. */
  private applyContentLadder(ladder: WorldmapContentLadder): void {
    this.fxManager.setVisible(ladder.fx);
    this.fightsAreDrawn = ladder.fx;
    this.spireManager.setModelVisible(ladder.structureModels);
    this.mapSiteManager.setModelVisible(ladder.structureModels);
    this.strategicMarkers.setVisible(ladder.band === CameraView.Far);
    this.commitStrategicMarkers();
    this.refreshSelectedPlate();
  }

  /**
   * The selected thing's plate stays open in its token's place: the army taking orders, else what stands on the selected
   * hex (a structure is selected by its hex alone).
   */
  private syncTerrainGridFocus(): void {
    const selectedHex = useUIStore.getState().selectedHex;
    const armyHex =
      selectedHex && this.getHexagonEntity(sceneHexOf(selectedHex))?.army ? sceneHexOf(selectedHex) : null;
    const army = armyHex ? getWorldPositionForHex(armyHex) : null;
    this.proceduralTerrain.setGridFocus(this.gridCursor, army && { x: army.x, z: army.z });
  }

  private refreshAttackTargets(): void {
    const targets = new Set<ID>();
    for (const path of getLiveWorldmapEntityActions().actionPaths.values()) {
      if (ActionPaths.getActionType(path) !== ActionType.Attack) continue;
      const target = actorOnHex(this.getHexagonEntity(sceneHexOf(path[path.length - 1].hex)));
      if (target) targets.add(target.id);
    }
    this.mapPlates.setAttackTargets(targets);
  }

  private refreshSelectedPlate(): void {
    const selectedHex = useUIStore.getState().selectedHex;
    const onSelectedHex = selectedHex ? this.getHexagonEntity(sceneHexOf(selectedHex)) : undefined;
    const selectedEntityId =
      getLiveWorldmapEntityActions().selectedEntityId ?? onSelectedHex?.army?.id ?? onSelectedHex?.structure?.id;
    this.mapPlates.setSelected(
      selectedEntityId === undefined || selectedEntityId === null ? null : safeInteger(selectedEntityId),
    );
  }

  private registerWorldUpdateSubscriptions(): void {
    // Idempotence guard: a non-empty unsubscribe list means the listeners are live
    // (dispose empties it), so a redundant call must not double-subscribe.
    if (this.worldUpdateUnsubscribes.length > 0) {
      return;
    }
    this.registerBattleWorldUpdateSubscriptions();
    this.registerExplorerRewardWorldUpdateSubscriptions();
    this.registerSitePayoutWorldUpdateSubscriptions();
  }

  /**
   * The player's own site cleared (design §3.11 §3): the guard falls with a dust burst on its tile, the card slides up
   * and the payout flies home. The story only starts the flourish; the balance and the tile render from their facts.
   */
  private registerSitePayoutWorldUpdateSubscriptions(): void {
    this.addWorldUpdateSubscription(
      this.worldUpdateListener.SitePayouts.onSitePayout((payout) => {
        if (getActiveGameSyncRuntime()?.getStatus() !== "running") return;
        if (payout.ownerAddress === null || !isAddressEqualToAccount(payout.ownerAddress)) return;
        const tile = Position.fromContract(payout.coord).getNormalized();
        const hex = { col: tile.x, row: tile.y };
        // The fallen site's tile card goes with it; the card of what it paid takes its place.
        letGoOfClearedSite(payout.coord);
        playSiteClear({
          clear: payout,
          at: projectHexToScreen(hex, this.camera),
          isFirst: this.isFirstWinOf(payout.explorerId, payout.siteId),
          units: () => this.mapPlates.unitsOnScreen(),
          blow: this.combatPresentationRuntime.defeatOn(payout.siteId),
          burst: () => {
            const world = getWorldPositionForHex(hex);
            if (payout.freedPet) {
              const home = this.getStructureHexPosition(payout.freedPet.home);
              this.structureManager.freePet(
                payout.siteId,
                payout.freedPet,
                world,
                home && getWorldPositionForHex(home),
                useWorldAppearanceStore.getState().reducedMotion,
              );
              return;
            }
            this.playBurst(new Vector3(world.x, 0.1, world.z), "site.clear", 1);
          },
        });
      }),
    );
  }

  private tellFightOnPlate(entityId: ID, troops: FoughtTroops, place: TroopNumberPlace): FightLoss {
    const loss = this.fxManager.fightTells(entityId, troops, place);
    const refreshPlate = () => {
      this.armyManager.refreshPlate(entityId);
      this.structureManager?.refreshPlate(entityId);
    };
    refreshPlate();
    return {
      blow: (step) => {
        if (troops.after === 0) this.mapPlates.standFallen(entityId);
        loss.blow(step);
        refreshPlate();
      },
      over: () => {
        loss.over();
        refreshPlate();
        this.mapPlates.letFallenLeave(entityId);
      },
    };
  }

  private isShown(): boolean {
    return !this.isSwitchedOff && this.sceneManager.getCurrentScene() === SceneName.WorldMap;
  }

  private isFirstWinOf(explorerId: ID, siteId: ID): boolean {
    const gameId = configManager.getActiveGameId();
    const winner = this.game.store.get("ExplorerTroops", { game_id: gameId, explorer_id: BigInt(explorerId) });
    const home = winner && armyHomeStructureId(winner);
    return home != null && isFirstWin(this.game.store, gameId, { siteId, home });
  }

  private registerBattleWorldUpdateSubscriptions(): void {
    this.addWorldUpdateSubscription(
      this.worldUpdateListener.BattleEvent.onBattleUpdate((update: BattleEventSystemUpdate) => {
        if (this.isShown() && document.visibilityState === "visible")
          this.combatPresentationRuntime.replayIndexed(update);
        const { attackerId, defenderId } = update.battleData;
        if (attackerId && defenderId) {
          this.addCombatRelationship(attackerId, defenderId);
          this.recalculateArrowsForEntity(attackerId);
          this.recalculateArrowsForEntity(defenderId);
        }
      }),
    );
  }

  private registerExplorerRewardWorldUpdateSubscriptions(): void {
    this.addWorldUpdateSubscription(
      this.worldUpdateListener.ExplorerReward.onExplorerRewardEventUpdate((update: ExplorerRewardSystemUpdate) => {
        this.handleExplorerRewardEvent(update);
      }),
    );
  }

  private initializeWorldmapInteractionRuntime(): void {
    this.selectedHexManager = new SelectedHexManager(this.scene, this.getTerrainSurface(), this.getGroundLights());
    this.orderTargetRing = new HoverHexManager(this.scene, this.getTerrainSurface());
    this.ownershipRings = new OwnershipRingLayer(this.scene, this.getTerrainSurface());
    this.interactionAdapter = createWorldmapInteractionAdapter({
      state: this.state,
      store: this.game.store,
    });
    this.interactiveHexManager.applyHoverPalette(resolveHoverVisualPalette({ hasSelection: false }));
    this.interactiveHexManager.setSurfaceVisibility(false);
    this.interactiveHexManager.setHoverVisualMode("outline");
  }

  /** Releases the rings the interaction runtime drew on the map, each one it created, so a new game draws its own. */
  private disposeWorldmapInteractionRuntime(): void {
    this.selectedHexManager.dispose();
    this.orderTargetRing.dispose();
    this.ownershipRings.dispose();
  }

  private bindWorldmapSceneUiLifecycle(): void {
    // The minimap follows the camera through publishCameraView; it moves the camera through "minimapCameraMove".
    this.updateCameraTargetHexThrottled = throttle(this.updateCameraTargetHex, this.cameraTargetHexUpdateIntervalMs);
    this.refreshVisualTerrainWindowThrottled = throttle(() => {
      void this.refreshVisualTerrainWindowFromCamera();
    }, WORLDMAP_CHUNK_POLICY.visualPresentation.cameraSampleThrottleMs);
    this.minimapCameraMoveThrottled = throttle(() => {
      const target = this.minimapCameraMoveTarget;
      if (!target) {
        return;
      }
      this.moveCameraToMapPosition(target, "minimap", 0.25);
    }, 16);

    window.addEventListener("minimapCameraMove", this.minimapCameraMoveHandler as EventListener);
    window.addEventListener("minimapZoom", this.minimapZoomHandler as EventListener);
    window.addEventListener(ARMY_SELECT_REQUEST_EVENT, this.armySelectRequestHandler);
    window.addEventListener(LAYER_VIEW_REQUEST_EVENT, this.layerViewRequestHandler);
    window.addEventListener(PLACE_VIEW_REQUEST_EVENT, this.placeViewRequestHandler);
    window.addEventListener(ORDER_REQUEST_EVENT, this.orderRequestHandler);
    window.addEventListener(DEPLOY_ON_MAP_EVENT, this.deployOnMapHandler);
    this.keyboardOpenedOff = onKeyboardOpened(() => this.frameDeployOverKeyboard());
    this.controls.addEventListener("change", this.handleWorldmapControlsChange);
    window.addEventListener("resize", this.handleTerrainViewportResize);
    this.updateCameraTargetHexThrottled();
    this.refreshVisualTerrainWindowThrottled();
  }

  private registerWorldmapShortcuts(): void {
    this.shortcutManager = new SceneShortcutManager("worldmap", this.sceneManager);
    if (this.shortcutManager.hasShortcuts()) {
      return;
    }

    const shouldCycleStructuresForTab = () => useUIStore.getState().leftNavigationView === LeftView.MilitaryView;
    const getRealmStructuresForTab = () =>
      this.playerStructures.filter((structure) => structure.category === StructureType.Realm);

    this.shortcutManager.registerShortcut({
      id: "cycle-armies",
      key: "Tab",
      description: words.hud.cycleArmies,
      sceneRestriction: SceneName.WorldMap,
      condition: () => {
        if (shouldCycleStructuresForTab()) {
          return getRealmStructuresForTab().length > 0;
        }
        return this.hasEligibleArmyForTabCycle();
      },
      action: () => {
        if (shouldCycleStructuresForTab()) {
          this.selectNextRealmStructure();
          return;
        }
        void this.selectNextArmy();
      },
    });

    this.shortcutManager.registerShortcut({
      id: "cycle-structures",
      key: "Tab",
      modifiers: { shift: true },
      description: words.hud.cycleStructures,
      sceneRestriction: SceneName.WorldMap,
      condition: () => this.playerStructures.length > 0,
      action: () => this.selectNextStructure(),
    });

    this.shortcutManager.registerShortcut({
      id: "toggle-view",
      key: "v",
      description: words.hud.toggleView,
      sceneRestriction: SceneName.WorldMap,
      action: () => toggleMapHexView(),
    });

    this.shortcutManager.registerShortcut({
      id: "escape-handler",
      key: "Escape",
      description: words.hud.backOut,
      sceneRestriction: SceneName.WorldMap,
      action: () => this.backOutOneStep(),
    });
  }

  private backOutOneStep(): void {
    const { hoveredHex, nextOrder } = getLiveWorldmapEntityActions();
    const step = stepBackOnEscape({
      hudCarriesOrderVerb: this.hudCarriesOrderVerb(),
      orderPinned: hoveredHex !== null || nextOrder !== null,
      navigationViewOpen: this.isNavigationViewOpen(),
    });
    if (step === "cancel-order") this.cancelPinnedOrders();
    else if (step === "close-view") this.closeNavigationViews();
    else this.clearSelection();
  }

  /** Escape's first step back: the pinned order and the next one queued behind an order in flight both go. */
  private cancelPinnedOrders(): void {
    this.state.updateEntityActionHoveredHex(null);
    dropNextOrder("cancelled");
  }

  private setupCameraZoomHandler() {
    this.detachWorldmapZoomInput();
    this.wheelHandler = (event: WheelEvent) => {
      const normalizedWheelDelta = normalizeWorldmapWheelDelta({
        delta: event.deltaY,
        deltaMode: event.deltaMode,
        viewportHeight: window.innerHeight,
      });
      const normalizedHorizontalDelta = Math.abs(
        resolveWorldmapWheelPixelDelta({
          delta: event.deltaX,
          deltaMode: event.deltaMode,
          viewportHeight: window.innerHeight,
        }),
      );
      const mostlyVertical = Math.abs(normalizedWheelDelta.normalizedDelta) >= normalizedHorizontalDelta;

      if (!normalizedWheelDelta.direction || !mostlyVertical) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const surface = (event.currentTarget as HTMLElement).getBoundingClientRect();
      this.zoomCursor = new Vector2(
        ((event.clientX - surface.left) / surface.width) * 2 - 1,
        -((event.clientY - surface.top) / surface.height) * 2 + 1,
      );
      this.applyWorldmapZoomIntent({ type: "continuous_delta", delta: normalizedWheelDelta.normalizedDelta });
    };

    this.attachWorldmapZoomInput();
  }

  /** Desktop wheel uses easing; the shared touch controller applies direct camera updates. */
  private attachWorldmapZoomInput(): void {
    if (!this.wheelHandler) {
      return;
    }

    const canvas = this.controls.domElement;
    if (!(canvas instanceof HTMLElement)) {
      return;
    }

    canvas.addEventListener("wheel", this.wheelHandler, { passive: false });
    this.zoomInputTarget = canvas;
  }

  private detachWorldmapZoomInput(): void {
    const target = this.zoomInputTarget;
    this.zoomInputTarget = null;
    if (!target) {
      return;
    }

    if (this.wheelHandler) {
      target.removeEventListener("wheel", this.wheelHandler);
    }
  }

  private applyDirectionalZoomIntent(zoomOut: boolean) {
    this.zoomCursor = null;
    const delta = zoomOut ? MINIMAP_ZOOM_STEP_DELTA : -MINIMAP_ZOOM_STEP_DELTA;
    this.applyWorldmapZoomIntent({ type: "continuous_delta", delta });
  }

  private applyWorldmapZoomIntent(intent: ZoomIntent): void {
    this.publishWorldmapZoomSnapshot(this.zoomCoordinator.applyIntent(intent));
  }

  protected override beginTouchNavigation(): void {
    this.zoomCursor = null;
    this.publishWorldmapZoomSnapshot(this.zoomCoordinator.beginDirectManipulation(this.getCurrentCameraDistance()));
  }

  protected override applyTouchZoomDistance(distance: number): void {
    const snapshot = this.zoomCoordinator.applyDirectDistance(distance);
    this.positionWorldmapCameraAtDistance(snapshot.actualDistance);
    this.publishWorldmapZoomSnapshot(snapshot);
  }

  protected override endTouchNavigation(): void {
    this.zoomCoordinator.endDirectManipulation();
  }

  public override getCurrentCameraView(): CameraView {
    return this.zoomCoordinator.getSnapshot().stableBand;
  }

  public override addCameraViewListener(listener: (view: CameraView) => void) {
    this.worldmapCameraViewListeners.add(listener);
    listener(this.getCurrentCameraView());
  }

  public override removeCameraViewListener(listener: (view: CameraView) => void) {
    this.worldmapCameraViewListeners.delete(listener);
  }

  public override addCameraTransitionListener(listener: (status: WorldmapCameraTransitionStatus) => void) {
    this.worldmapCameraTransitionListeners.add(listener);
    listener(this.lastPublishedZoomStatus);
  }

  public override removeCameraTransitionListener(listener: (status: WorldmapCameraTransitionStatus) => void) {
    this.worldmapCameraTransitionListeners.delete(listener);
  }

  protected override get sunShadowStrength(): number {
    return MAP_SUN_SHADOW_STRENGTH;
  }

  private configureWorldmapShadows() {
    if (!this.mainDirectionalLight) {
      return;
    }
    // castShadow must not flip with the camera view: toggling the light's
    // topology rebuilds every material's shader graph (the multi-second zoom
    // freeze). The visual profile pins topology; the per-view part is the intensity
    // uniform. Per-mesh castShadow flags already empty the Far shadow pass.
    this.mainDirectionalLight.castShadow = this.getShadowsEnabled();
    this.setMainDirectionalShadowActive(this.getShadowsEnabled() && this.getCurrentCameraView() !== CameraView.Far);
  }

  private getCurrentCameraDistance(): number {
    return this.controls.object.position.distanceTo(this.controls.target);
  }

  private publishWorldmapZoomSnapshot(snapshot: WorldmapCameraSnapshot): void {
    const nextStableCameraView = snapshot.stableBand;
    if (nextStableCameraView !== this.lastPublishedStableCameraView) {
      this.lastPublishedStableCameraView = nextStableCameraView;
      this.worldmapCameraViewListeners.forEach((listener) => listener(nextStableCameraView));
    }

    const nextTransitionStatus: WorldmapCameraTransitionStatus =
      snapshot.status === "zooming" ? "transitioning" : "idle";
    if (nextTransitionStatus !== this.lastPublishedZoomStatus) {
      this.lastPublishedZoomStatus = nextTransitionStatus;
      this.recordZoomTransition(nextTransitionStatus, snapshot.actualDistance);
      publishMapSelection({ zooming: nextTransitionStatus === "transitioning" });
      this.worldmapCameraTransitionListeners.forEach((listener) => listener(nextTransitionStatus));
    }
  }

  private recordZoomTransition(status: WorldmapCameraTransitionStatus, settledDistance: number): void {
    if (status === "transitioning") {
      return;
    }
    this.persistSettledWorldmapZoom(settledDistance);
    // Direct manipulation ends without another camera move to flush deferred terrain work.
    if (this.zoomRefreshPlannerState.pendingLevel !== "none") this.handleWorldmapControlsChange();
  }

  private persistSettledWorldmapZoom(distance: number): void {
    const settled = Math.round(distance * 100) / 100;
    const stored = useCameraZoomStore.getState().worldmapDistance;
    if (stored !== null && Math.abs(stored - settled) < 0.05) {
      return;
    }
    useCameraZoomStore.getState().setWorldmapDistance(settled);
  }

  /**
   * Moves the camera onto a map position, by the one conversion every camera target goes through, for one of the
   * player's requests to look somewhere (CameraNavigation). A tap, a selection or an order never comes here.
   */
  public moveCameraToMapPosition(position: Position, reason: CameraNavigation, duration = 0): void {
    verboseLog("[Worldmap] camera moves for", reason);
    const hex = cameraHexOf(position);
    if (this.reachWorldOrigin(hex)) return;
    super.moveCameraToColRow(hex.col, hex.row, duration);
  }

  /**
   * Keeps a hex the camera goes to within reach of the floating world origin. Until the first pass is drawn the origin
   * simply moves to it. After that everything drawn stands relative to the old origin, so the camera jumps onto the hex
   * around the new one and the world is drawn again there, in the page as it is: a Frontier realm's neighbours sit
   * millions of hexes apart. True when the camera jumped.
   */
  private reachWorldOrigin(target: HexPosition): boolean {
    if (isWithinWorldOriginReach(target)) return false;
    setWorldOrigin(target);
    if (!this.worldOriginLocked) return false;
    super.moveCameraToColRow(target.col, target.row, 0);
    this.redrawWorld("world_origin_moved");
    return true;
  }

  public override isCrossLayerFlightTarget(): boolean {
    const col = this.locationManager.getCol();
    const row = this.locationManager.getRow();
    if (col === null || row === null) return false;
    if (activeMapLayer() || !isWithinWorldOriginReach({ col, row })) return true;
    const from = this.currentCameraContractHex();
    const rules = from && this.game ? this.expeditionGrid() : null;
    return Boolean(from && rules && isCrossLayerExpeditionMove(rules, from, contractHexOf({ col, row })));
  }

  private currentCameraContractHex(): { col: number; row: number } | null {
    if (!this.controls) return null;
    return contractHexOf(this.getCameraTargetHex());
  }

  private isDivingTo(to: { col: number; row: number }): boolean {
    return this.spireDive !== null && this.spireDive.to.col === to.col && this.spireDive.to.row === to.row;
  }

  private canDiveToContractHex(to: { col: number; row: number }): boolean {
    if (!this.hasInitialized || this.isSwitchedOff || !this.game) return false;
    if (this.sceneManager && this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return false;
    const from = this.currentCameraContractHex();
    const rules = from ? this.expeditionGrid() : null;
    return Boolean(from && rules && isCrossLayerExpeditionMove(rules, from, to));
  }

  public moveCameraToURLLocation(options: WorldmapUrlLocationMoveOptions = {}): void {
    const shouldRequestRefresh = this.resolveURLLocationRefreshRequest(options);
    const routeWorldPosition = resolvePlayRouteWorldPosition(window.location);
    if (routeWorldPosition) {
      const startedDive = this.moveCameraToRouteWorldPosition(routeWorldPosition);
      if (!startedDive) {
        this.requestURLLocationRefreshIfNeeded(shouldRequestRefresh);
      }
    }
    if (!this.hasInitialized) {
      this.alignInitialWorldmapCameraView();
    }
  }

  private moveCameraToRouteWorldPosition(routeWorldPosition: HexPosition): boolean {
    const { col, row } = routeWorldPosition;
    const target = contractHexOf(routeWorldPosition);
    if (this.canDiveToContractHex(target)) {
      const from = this.currentCameraContractHex();
      if (from) {
        void this.viewThroughSpire(from, target);
        return true;
      }
    }
    this.moveCameraToMapPosition(Position.fromNormalized({ x: col, y: row }), "address");
    return false;
  }

  private requestURLLocationRefreshIfNeeded(shouldRequestRefresh: boolean): void {
    if (!shouldRequestRefresh) {
      return;
    }

    this.requestChunkRefresh(true, "default");
  }

  private resolveURLLocationRefreshRequest(options: WorldmapUrlLocationMoveOptions): boolean {
    if (options.requestRefresh === false) {
      return false;
    }

    return !this.consumeInitialSetupUrlRefreshSkip();
  }

  private consumeInitialSetupUrlRefreshSkip(): boolean {
    const shouldSkipRefresh = this.skipNextInitialSetupUrlRefresh;
    this.skipNextInitialSetupUrlRefresh = false;
    return shouldSkipRefresh;
  }

  private alignInitialWorldmapCameraView(): void {
    this.alignWorldmapCameraToDistance(this.resolvePreferredWorldmapCameraDistance());
  }

  /** Player-persisted zoom distance, falling back to the scene's default. */
  private resolvePreferredWorldmapCameraDistance(): number {
    const range = { min: WORLDMAP_CAMERA_ZOOM.minDistance, max: WORLDMAP_CAMERA_ZOOM.maxDistance };
    return resolveStoredWorldmapCameraDistance(range) ?? WORLDMAP_CAMERA_ZOOM.defaultDistance;
  }

  private alignWorldmapCameraToDistance(distance: number): void {
    this.placeWorldmapCameraAtDistance(distance);
    this.zoomCoordinator.syncToDistance(distance, performance.now());
    this.lastControlsCameraDistance = this.getCurrentCameraDistance();
    this.publishWorldmapZoomSnapshot(this.zoomCoordinator.getSnapshot());
    // Camera state is state, not an event: entry and resume publish it now, not on the next throttled change.
    this.updateCameraTargetHex();
  }

  /** Places the camera on the worldmap's fixed azimuth at `distance`, pitched per the zoom profile. */
  private placeWorldmapCameraAtDistance(distance: number): void {
    this.positionWorldmapCameraAtDistance(distance);
    this.notifyControlsChanged();
  }

  private positionWorldmapCameraAtDistance(distance: number): void {
    const pitch = resolveWorldmapCameraPitchRadians(distance);
    this.cameraAngle = pitch;
    this.strategicMarkers.setViewPitch(pitch);
    this.controls.object.position.set(
      this.controls.target.x,
      this.controls.target.y + Math.sin(pitch) * distance,
      this.controls.target.z + Math.cos(pitch) * distance,
    );
  }

  private getEntityOwnerAddress(entityId: ID): ContractAddress | undefined {
    if (this.worldSpatialProjection.getArmy(entityId)) return this.getArmyOwnerAddress(entityId);

    return this.game.store.get("Structure", { game_id: configManager.getActiveGameId(), entity_id: entityId })?.owner;
  }

  private getArmyOwnerAddress(entityId: ID): ContractAddress {
    const explorer = this.game.store.require("ExplorerTroops", {
      game_id: configManager.getActiveGameId(),
      explorer_id: entityId,
    });
    const home = armyHomeStructureId(explorer);
    return home === null ? ContractAddress(0n) : this.getStructureOwnerAddress(home);
  }

  private getArmyOwnerStructureId(entityId: ID): ID | null {
    const explorer = this.game.store.get("ExplorerTroops", {
      game_id: configManager.getActiveGameId(),
      explorer_id: entityId,
    });
    return explorer ? armyHomeStructureId(explorer) : null;
  }

  private getArmyDisplayPosition(entityId: ID): HexPosition | undefined {
    const army = this.worldSpatialProjection.getArmy(entityId);
    if (!army) return undefined;
    const normalized = Position.fromContract({ x: army.hexCoords.col, y: army.hexCoords.row }).getNormalized();
    return { col: normalized.x, row: normalized.y };
  }

  private getArmyAtHex(hexCoords: HexPosition): HexEntityInfo | undefined {
    const contract = Position.fromNormalized({ x: hexCoords.col, y: hexCoords.row }).getContract();
    const renderable = this.worldSpatialProjection
      .getArmiesAtHex({ alt: activeMapLayer(), col: contract.x, row: contract.y })
      .find(({ entityId }) => {
        const pendingPosition = this.getArmyDisplayPosition(entityId);
        return pendingPosition?.col === hexCoords.col && pendingPosition.row === hexCoords.row;
      });
    return renderable ? { id: renderable.entityId, owner: this.getArmyOwnerAddress(renderable.entityId) } : undefined;
  }

  /**
   * The viewer's army whose order in flight takes it to this tile (a scene hex). It answers the viewer's own click
   * there until the order's outcome; the army stands where the store has it for everything else.
   */
  private getOwnArmyOrderedTo(hexCoords: HexPosition): HexEntityInfo | undefined {
    const ordered = this.selectableArmies.find(({ entityId }) => {
      const to = inFlight("army", entityId)?.to;
      return to?.col === hexCoords.col && to.row === hexCoords.row;
    });
    return ordered && { id: ordered.entityId, owner: this.getArmyOwnerAddress(ordered.entityId) };
  }

  private resolveContractHexKey(hexCoords: HexPosition): string {
    const contract = Position.fromContract({ x: hexCoords.col, y: hexCoords.row }).getContract();
    return `${contract.x},${contract.y}`;
  }

  private getStructureOwnerAddress(entityId: ID): ContractAddress {
    return ContractAddress(
      this.game.store.require("Structure", {
        game_id: configManager.getActiveGameId(),
        entity_id: entityId,
      }).owner,
    );
  }

  private handleExplorerRewardEvent(update: ExplorerRewardSystemUpdate): void {
    if (this.isRewardDebugEnabled()) {
      console.debug("[ExplorerRewardEvent] update", update);
    }

    const { explorerId, resourceId, amount, coord } = update;
    if (!resourceId) return;
    const ownerAddress = this.getEntityOwnerAddress(explorerId);
    const tile = Position.fromContract(coord).getNormalized();
    playRevealYield({
      resourceId,
      amount,
      from: projectHexEastEdgeToScreen({ col: tile.x, row: tile.y }, this.camera),
      own: ownerAddress !== undefined && isAddressEqualToAccount(ownerAddress),
    });
  }

  private isRewardDebugEnabled(): boolean {
    return Boolean((globalThis as { __ETERNUM_DEBUG_REWARD_EVENTS__?: boolean }).__ETERNUM_DEBUG_REWARD_EVENTS__);
  }

  // methods needed to add worldmap specific behavior to the click events
  protected onHexagonMouseMove(hex: { hexCoords: HexPosition; position: Vector3 } | null): void {
    this.gridCursor = hex ? { x: hex.position.x, z: hex.position.z } : null;
    const nextHexCoords = hex?.hexCoords ?? null;
    const hoverPalette = this.resolveContextualHoverPalette(nextHexCoords);
    const nextHoverReconciliation: WorldmapHoverReconciliationSnapshot = {
      hex: nextHexCoords ? { col: nextHexCoords.col, row: nextHexCoords.row } : null,
      palette: hoverPalette,
    };
    if (!shouldReconcileWorldmapHover(this.lastHoverReconciliation, nextHoverReconciliation)) {
      return;
    }
    this.lastHoverReconciliation = nextHoverReconciliation;

    if (hex === null) {
      if (this.previouslyHoveredHex) {
        this.traceChunk("mouse_chunk_leave", {
          previousHoveredHex: this.previouslyHoveredHex,
          previousHoveredChunkKey: this.resolveChunkKeyForHexPosition(this.previouslyHoveredHex),
        });
      }
      this.previouslyHoveredHex = null;
      this.armyManager.setHoveredArmy(null);
      this.showOrderUnderPointer(null);
      this.state.setHoveredHex(null);
      this.interactiveHexManager.applyHoverPalette(hoverPalette);

      // Reset cursor when leaving hex
      document.body.style.cursor = "default";

      // Handle label collapse on hex leave
      this.currentHoverLabelHex = null;
      this.clearPendingHoverLabelRecovery("hex_leave");
      this.hoverLabelManager.onHexLeave();
      this.hoverMapSite(null);
      this.refreshSelectedPlate();
      return;
    }
    const { hexCoords } = hex;
    const hoveredChunkKey = this.resolveChunkKeyForHexPosition(hexCoords);
    if (this.previouslyHoveredHex?.col !== hexCoords.col || this.previouslyHoveredHex?.row !== hexCoords.row) {
      this.traceChunk("mouse_chunk_enter", {
        hoveredHex: hexCoords,
        hoveredChunkKey,
      });
    }
    this.previouslyHoveredHex = hexCoords;
    const { army: hoveredArmy } = this.getHexagonEntity(hexCoords);
    this.armyManager.setHoveredArmy(hoveredArmy?.id ?? null);

    // Handle label expansion on hover
    this.currentHoverLabelHex = hexCoords;
    this.reconcileHoverLabels("hover");
    this.hoverMapSite(hexCoords);
    this.refreshSelectedPlate();

    const { selectedEntityId, actionPaths } = getLiveWorldmapEntityActions();
    // Entity IDs can be valid falsy values (for example 0), so nullish checks
    // are required to distinguish "no selection" from a real selected entity.
    const hasOrders = selectedEntityId !== null && selectedEntityId !== undefined && actionPaths.size > 0;
    if (hasOrders || this.hudCarriesOrderVerb() || this.selectedArmyId() !== null)
      this.showOrderUnderPointer(hexCoords);

    this.interactiveHexManager.applyHoverPalette(hoverPalette);
  }

  /**
   * Whether this game's HUD carries the order's verb (orderVerbOnHud): there the pointer never moves a named order. In
   * every mode a right-click (a long-press) sends the order at once.
   */
  private hudCarriesOrderVerb(): boolean {
    return orderVerbOnHud({ frontier: this.isFrontierHud(), layout: hudLayoutNow() });
  }

  private isFrontierHud(): boolean {
    return getGameModeId() === "frontier";
  }

  /**
   * The order under the pointer. Where the HUD has no verb it is the preview itself; where the HUD carries the verb
   * the pointer only names the tile on the tooltip (the highlight colours' legend, and "Unexplored" on a tile nobody
   * has revealed) and a click opens the preview.
   */
  private showOrderUnderPointer(hexCoords: HexPosition | null): void {
    if (!this.hudCarriesOrderVerb()) this.state.updateEntityActionHoveredHex(hexCoords);
    this.pointerOrderTip.point(hexCoords);
  }

  /** The tile's line where it sits on screen now; with an army selected in every mode, and always where the HUD names tiles. */
  private placeOrderTip(hexCoords: HexPosition): PlacedLine | null {
    if (!this.hudCarriesOrderVerb() && this.selectedArmyId() === null && !this.isDeployTile(hexCoords)) return null;
    if (this.isToldAtTheFight(hexCoords)) return null;
    const tip = this.nameOrderAt(hexCoords);
    return tip && this.placeBesideTile(hexCoords, tip);
  }

  private isDeployTile(hexCoords: HexPosition): boolean {
    return resolveSpawnActionPath(hexCoords, getLiveWorldmapEntityActions().actionPaths) !== null;
  }

  private isToldAtTheFight(hexCoords: HexPosition): boolean {
    if (useFightHoldStore.getState().isVictoryTold) return true;
    const { army, structure } = this.getHexagonEntity(hexCoords);
    const foeId = useFoeBlockStore.getState().block?.foeId;
    return [army?.id, structure?.id].some((id) => id !== undefined && (id === foeId || areFightFiguresHeld(id)));
  }

  /** A line of the scene's own words beside a tile, clear of the opened plates, as the order's line stands. */
  private placeLineAt(hexCoords: HexPosition, line: string): PlacedLine | null {
    return this.placeBesideTile(hexCoords, { line, cost: null });
  }

  private placeBesideTile(hexCoords: HexPosition, tip: OrderTip): PlacedLine | null {
    const face = this.mapDrawing.orderLine(tip);
    const at = this.mapPlates.placeOrderLine({
      at: projectHexToScreen(hexCoords, this.camera),
      size: lineSizeOnPage(face),
      foot: openMapArea({ width: window.innerWidth, height: window.innerHeight }).bottom,
    });
    return at && { face, at };
  }

  /** The army whose orders the map shows, or null when the selection is no army. */
  private selectedArmyId(): ID | null {
    const { selectedEntityId } = getLiveWorldmapEntityActions();
    if (selectedEntityId === null || selectedEntityId === undefined) return null;
    return this.worldSpatialProjection.getArmy(selectedEntityId) !== undefined ? selectedEntityId : null;
  }

  private hoverMapSite(hex: HexPosition | null): void {
    const tile = hex && Position.fromNormalized({ x: hex.col, y: hex.row }).getContract();
    const site = tile ? { col: tile.x, row: tile.y } : null;
    this.mapSiteManager?.hover(site);
    this.spireManager?.hover(site);
  }

  private nameOrderAt(hexCoords: HexPosition, refusal = this.refusalToldAt(hexCoords)): OrderTip | null {
    const key = ActionPaths.posKey(hexCoords, true);
    const path = getLiveWorldmapEntityActions().actionPaths.get(key);
    const army = this.selectedArmyRow();
    const armyTroops = army?.troops;
    const site = this.usableSiteAt(hexCoords);
    const gameId = configManager.getActiveGameId();
    const tile = { col: hexCoords.col + FELT_CENTER(), row: hexCoords.row + FELT_CENTER() };
    return orderTip({
      path,
      exploreStamina: army
        ? configManager.getExploreStaminaCost(army.troops.category, armyOaths(this.game.store, army))
        : 0,
      food: armyTroops ? orderFood(path, armyTroops) : { wheat: 0, fish: 0 },
      guardGrowth: darkGrowthPercent(this.game.store, gameId, tile),
      ambush: ambushingFoesAt(this.game.store, gameId, tile),
      explored: this.exploredTiles.get(hexCoords.col)?.has(hexCoords.row) === true,
      refusal,
      short: this.refusedNeedHeld(refusal),
      site: site ? siteUseFacts(this.game.store, site, army, getBlockTimestamp().currentDefaultTick) : undefined,
      byRealm: getLiveWorldmapEntityActions().selectedEntityId != null && this.selectedArmyId() === null,
      merges: this.isFrontierHud() && this.getHexagonEntity(hexCoords).army !== undefined,
    });
  }

  private refusalToldAt(hexCoords: HexPosition): OrderRefusal | undefined {
    const { army } = this.getHexagonEntity(hexCoords);
    if (army && isAddressEqualToAccount(army.owner)) return undefined;
    const armyId = this.selectedArmyId();
    if (armyId !== null && this.isArmysSpire(armyId, hexCoords)) return undefined;
    return this.orderRefusals.get(ActionPaths.posKey(hexCoords, true));
  }

  /** The selected army's troops row, or undefined when the selection is no army. */
  private selectedArmyRow() {
    const armyId = this.selectedArmyId();
    if (armyId === null) return undefined;
    const army = this.game.store.get("ExplorerTroops", {
      game_id: configManager.getActiveGameId(),
      explorer_id: safeInteger(armyId),
    });
    return army && currentArmy(this.game.store, army);
  }

  private refusedNeedHeld(refusal: OrderRefusal | undefined): Short | undefined {
    if (refusal?.reason === "stamina") return this.selectedArmyShortOf(refusal.need);
    if (refusal?.reason === "food") return this.selectedArmyRealmFood(refusal);
    return undefined;
  }

  private selectedArmyRealmFood({ of, need }: Extract<OrderRefusal, { reason: "food" }>): Short | undefined {
    const row = this.selectedArmyRow();
    if (!row) return undefined;
    const food = realmStock(
      this.game.store,
      safeInteger(row.owner),
      of === "fish" ? ResourcesIds.Fish : ResourcesIds.Wheat,
      getBlockTimestamp().currentDefaultTick,
    );
    return { held: food.held, wait: realmWait(food, need) };
  }

  private selectedArmyShortOf(need: number): { held: number; wait: number | undefined } | undefined {
    const row = this.selectedArmyRow();
    const troops = row && resolveExplorerTroops(this.game.store, row);
    if (!troops) return undefined;
    const { currentDefaultTick } = getBlockTimestamp();
    return {
      held: Number(StaminaManager.getStamina(troops, currentDefaultTick).amount),
      wait: staminaWaitSeconds(StaminaManager.getStaminaWait(troops, need, currentDefaultTick)),
    };
  }

  protected onHexagonDoubleClick(hexCoords: HexPosition) {
    runWorldmapDoubleClick(this.doubleClickTargetAt(hexCoords), {
      throughSpire: () => this.lookThroughSpire(hexCoords),
      enterStructure: () => this.enterStructureFromSelectedHex(hexCoords),
    });
  }

  /** What stands on a double-clicked hex (normalized), as runWorldmapDoubleClick reads it. */
  private doubleClickTargetAt(hexCoords: HexPosition): DoubleClickTarget {
    if (this.litSpireAt(hexCoords) || this.isLayerSpireHex(hexCoords)) return { kind: "spire" };
    const { structure } = this.getHexagonEntity(hexCoords);
    const standing =
      structure &&
      this.game.store.get("Structure", { game_id: configManager.getActiveGameId(), entity_id: structure.id });
    return standing ? { kind: "structure", category: standing.base.category } : { kind: "other" };
  }

  /** Frontier's lit spire on a hex (normalized), with its realm; a game without expeditions lights none. */
  private litSpireAt(hexCoords: HexPosition) {
    const gameId = configManager.getActiveGameId();
    if (!readExpeditionRules(this.game.store, gameId)) return undefined;
    const { x, y } = Position.fromNormalized({ x: hexCoords.col, y: hexCoords.row }).getContract();
    const now = getBlockTimestamp().currentBlockTimestamp;
    return expeditionSpireAt(this.game.store, gameId, { col: x, row: y }, now, accountAddress());
  }

  /** Whether a spire between Eternum's two layers stands on a hex (normalized). */
  private isLayerSpireHex(hexCoords: HexPosition): boolean {
    const { x, y } = Position.fromNormalized({ x: hexCoords.col, y: hexCoords.row }).getContract();
    const tile = this.worldSpatialProjection.getTileAtHex({ col: x, row: y, alt: activeMapLayer() });
    return tile?.occupierType === TileOccupier.Spire;
  }

  /**
   * The view through a spire, as an army passing it switches it (followArmyCrossing): Eternum's other layer, or the
   * Ethereal layer below Frontier's lit spire.
   */
  private lookThroughSpire(hexCoords: HexPosition): void {
    const spire = this.litSpireAt(hexCoords);
    if (!spire) {
      useUIStore.getState().setMapLayer(!activeMapLayer());
      return;
    }
    const below = spireEtherealView(this.game.store, spire);
    if (below) void this.viewThroughSpire(spire, below);
  }

  /**
   * The camera passes from one tile to another through a spire, the view left drawn there: Frontier's layers, down the
   * same map, by a dive through the region's spire (diveThroughSpire); Eternum's other layer, which the follow has
   * switched already, by a move onto it. Every view switch through a spire (an army's crossing, a double-click on the
   * spire, the layer chooser) comes here. True once the view lands; false when a newer writer of the camera (a newer
   * view's dive among them) or the map's exit cut the dive short.
   */
  private async viewThroughSpire(
    from: { col: number; row: number },
    to: { col: number; row: number },
  ): Promise<boolean> {
    if (this.isDivingTo(to)) {
      return this.spireDive!.dive.done;
    }
    this.releaseArrival();
    const rules = readExpeditionRules(this.game.store, configManager.getActiveGameId());
    if (!rules) {
      await this.cutToMapHex(to);
      return true;
    }
    const gameId = configManager.getActiveGameId();
    const spires = expeditionSpires(this.game.store, gameId, getBlockTimestamp().currentBlockTimestamp);
    const crossing = resolveSpireCrossingPortal(rules, from, to, spires);
    const dive = diveThroughSpire(
      this.controls,
      (claim) => this.spireDiveStage(claim),
      crossing,
      useWorldAppearanceStore.getState().reducedMotion,
    );
    if (expeditionDepth(rules, { y: to.row }) === DEEP_DEPTH) void this.deepArenaManager.prepareGates();
    const active = { dive, to };
    this.spireDive = active;
    try {
      return await dive.done;
    } catch (error) {
      console.error("[WorldMap] Failed to draw the destination", error);
      reportSceneFailure(SceneName.WorldMap);
      return false;
    } finally {
      if (this.spireDive === active) {
        this.spireDive = null;
        this.releaseArrival();
      }
    }
  }

  /** The camera onto a map tile at once, the world drawn around it before it is shown. */
  private async cutToMapHex({ col, row }: { col: number; row: number }): Promise<void> {
    this.moveCameraToMapPosition(Position.fromContract({ x: col, y: row }), "spire");
    this.notifyControlsChanged();
    const terrain = this.refreshVisualTerrainWindowFromCamera();
    const chunks = this.updateVisibleChunks(true, { reason: "default", triggerReason: "spire_crossing" });
    await new Promise<void>((drawn, reject) => {
      const failed = (error: unknown) => {
        if (this.arrival === arrival) this.releaseArrival();
        reject(error);
      };
      const arrival = { drawn, failed, ready: false };
      this.arrival = arrival;
      void Promise.all([terrain, chunks, this.deepArenaManager.gatesReady]).then(() => {
        arrival.ready = true;
      }, failed);
    });
  }

  /** The dive's camera, written only through its claim: once a newer writer takes the camera, the dive writes nothing. */
  private spireDiveStage(claim: CameraClaim): SpireDiveStage {
    return {
      pose: () => ({ position: this.camera.position.clone(), target: this.controls.target.clone() }),
      fly: (position, target, seconds, ease) =>
        new Promise((resolve) => claim.move(() => this.cameraAnimate(position, target, seconds, resolve, { ease }))),
      place: (position, target) => claim.move(() => this.placeCamera(position, target)),
      cutTo: (hex) =>
        new Promise<void>((resolve, reject) => claim.move(() => this.cutToMapHex(hex).then(resolve, reject))),
      pointOf: (hex) => this.hexSpace.positionForHex(cameraHexOf(Position.fromContract({ x: hex.col, y: hex.row }))),
      veil: async (opacity, ms) => {
        if (opacity) this.mapPlates.setVisible(false);
        await coverMap(opacity, ms);
        if (mapIsClear() && !this.isSwitchedOff) this.mapPlates.setVisible(true);
      },
      hold: () => this.holdCamera(),
    };
  }

  private enterStructureFromSelectedHex(hexCoords: HexPosition) {
    const { structure } = this.getHexagonEntity(hexCoords);
    if (!structure) {
      return;
    }

    void this.enterStructureFromWorldmap(structure, hexCoords);
  }

  private async enterStructureFromWorldmap(structure: HexEntityInfo, hexCoords: HexPosition) {
    const isMine = isViewerOwner(structure.owner, accountAddress());

    const worldMapPosition = Position.fromNormalized({ x: hexCoords.col, y: hexCoords.row });

    const shouldSpectate = this.state.isSpectating || !isMine;

    this.interactionAdapter.enterStructure({
      hexCoords,
      structureId: structure.id,
      spectator: shouldSpectate,
      worldMapPosition,
    });
  }

  /** What stands on a scene hex (normalized); action paths carry contract hexes and convert with sceneHexOf first. */
  protected getHexagonEntity(hexCoords: HexPosition) {
    const position = Position.fromNormalized({ x: hexCoords.col, y: hexCoords.row });
    const hex = position.getNormalized();
    const contractHex = position.getContract();
    const army = this.getArmyAtHex({ col: hex.x, row: hex.y });
    const standing = this.worldSpatialProjection.getStandingStructureAtHex({
      alt: activeMapLayer(),
      col: contractHex.x,
      row: contractHex.y,
    });
    const structure = standing
      ? { id: standing.entityId, owner: this.getStructureOwnerAddress(standing.entityId) }
      : undefined;

    return { army, structure };
  }

  private reconcileHoverLabels(reason: HoverLabelRecoveryReason = "hover"): HoverLabelReconcileResult | null {
    return this.hoverLabelRecovery.reconcile(reason);
  }

  private retryPendingHoverLabelRecovery(reason: HoverLabelRecoveryReason): void {
    this.hoverLabelRecovery.retry(reason);
  }

  private runPendingHoverLabelRecoveryFrame(): void {
    this.hoverLabelRecovery.runFrame();
  }

  private clearPendingHoverLabelRecovery(reason: string): void {
    this.hoverLabelRecovery.clear(reason);
  }

  /** The tile of the labelled thing the pointer is on: its model covers the tile behind it, at every zoom. */
  protected override pickStandingThing(ray: Ray): HexPosition | null {
    const point = this.mapPlates.thingHitBy(ray);
    return point && this.hexSpace.hexForPosition(point);
  }

  /**
   * A tile's facts, as a desktop's pointer resting on it shows them: its plate, and the selected army's order there
   * with its cost, or why none. They stand until the next tap.
   */
  private showTileFacts(hexCoords: HexPosition): void {
    this.onHexagonMouseMove({ hexCoords, position: getWorldPositionForHex(hexCoords) });
    this.pointerOrderTip.hold(hexCoords);
    this.tileFacts?.abort();
    this.tileFacts = new AbortController();
    const { signal } = this.tileFacts;
    const onPress = ({ target }: Event) => {
      if (target !== this.inputSurface) this.putTileFactsAway();
    };
    window.addEventListener("pointerdown", onPress, { capture: true, signal });
    window.addEventListener("keydown", () => this.putTileFactsAway(), { capture: true, signal });
  }

  private putTileFactsAway(): void {
    if (!this.tileFacts) return;
    this.tileFacts.abort();
    this.tileFacts = null;
    this.onHexagonMouseMove(null);
  }

  /**
   * What a tap or click on the map does (hexCoords is normalized). It selects, opens a card or gives an order, and
   * leaves the camera where the player put it (CameraNavigation).
   */
  protected onHexagonClick(hexCoords: HexPosition | null) {
    this.pointerOrderTip.dropRefusal();
    this.putTileFactsAway();
    if (
      usePopoverStore.getState().openId === "army-deployment" &&
      resolveSpawnActionPath(hexCoords, getLiveWorldmapEntityActions().actionPaths)
    )
      return;
    if (hexCoords && this.tapActsForSelection(hexCoords) && this.answerTapWithSelectedOrder(hexCoords)) return;
    const viewer = accountAddress();
    const { army: standingArmy, structure } = hexCoords
      ? this.getHexagonEntity(hexCoords)
      : { army: undefined, structure: undefined };
    const army = standingArmy ?? (hexCoords ? this.getOwnArmyOrderedTo(hexCoords) : undefined);
    const own = hexCoords && !army ? this.ownSelectionAt(hexCoords) : null;
    if (hexCoords && own?.kind === "supply-post") {
      this.handleHexSelection(hexCoords, true);
      this.onStructureSelection(own.id, hexCoords);
      return;
    }
    const clickPlan = resolveWorldmapHexClickPlan({
      hexCoords,
      accountAddress: viewer,
      army: army ? { id: army.id, owner: army.owner } : undefined,
      structure: structure ? { id: structure.id, owner: structure.owner } : undefined,
    });

    if (!hexCoords) {
      this.clearSelection();
      return;
    }
    if (clickPlan.kind === "ignore") {
      return;
    }
    if (clickPlan.selection.type === "clear" && this.keepsArmyOnClick(hexCoords)) {
      this.openTargetCardForSelectedArmy(contractHexOf(hexCoords));
      return;
    }

    if (structure) {
      verboseLog("[Worldmap] Structure entity id clicked:", structure.id);
    }

    const selectedArmy = this.selectedArmyId();
    this.handleHexSelection(
      hexCoords,
      clickPlan.isMine,
      clickPlan.selection.type === "structure"
        ? "ui.select"
        : clickPlan.selection.type === "clear" && selectedArmy !== null
          ? "ui.deselect"
          : undefined,
    );

    if (clickPlan.selection.type === "army") {
      // The plan selects an army only for the viewer who owns it, so a viewer is present here.
      const { entityId } = clickPlan.selection;
      this.onArmySelection(entityId, viewer!);
      if (hudLayoutNow() !== "phone" || selectedArmy === entityId) tellArmyPickedOnMap(entityId);
      this.logInteractionDebug("army_selected_via_left_click", {
        entityId: clickPlan.selection.entityId,
        hexCoords,
        ...this.getInteractionDebugSnapshot(),
      });
      return;
    }

    if (clickPlan.selection.type === "structure") {
      this.onStructureSelection(clickPlan.selection.entityId, hexCoords);
      this.logInteractionDebug("structure_selected_via_left_click", {
        entityId: clickPlan.selection.entityId,
        hexCoords,
        ...this.getInteractionDebugSnapshot(),
      });
      return;
    }

    this.logInteractionDebug("non_action_selection_cleared_via_left_click", {
      hexCoords,
      selectionType: clickPlan.selection.type,
      ...this.getInteractionDebugSnapshot(),
    });
    this.clearEntitySelection();
  }

  /**
   * On a desktop, a click on another's thing (a beast's site, an army, a structure, a crate) keeps the selected army,
   * and that tile's card opens for it: only Escape, its ×, or another selection lets it go (owner, 27 October 2026: "I
   * wanna be able to select an army and do all kind of actions without deselecting and reselecting the army").
   */
  private keepsArmyOnClick(hexCoords: HexPosition): boolean {
    return hudLayoutNow() !== "phone" && this.selectedArmyId() !== null && !this.isBareGround(hexCoords);
  }

  /**
   * Whether a tap or click acts for what is selected. The player's own army or structure is selected, on every device,
   * whatever order the selection has there (owner, 27 October 2026: "tapping/clicking any selectable thing … always
   * selects it"); a right-click or a phone's hold gives that order, a transfer. A desktop's click orders nothing: a
   * right-click does. There a click on bare ground lets go of the selected army or structure, as a click with nothing
   * selected ("Left clicking should remove the selected army/structure"); one on a thing opens it for the army. A
   * phone's tap keeps its rules elsewhere: it previews or pins the order at the tile.
   */
  private tapActsForSelection(hexCoords: HexPosition): boolean {
    if (this.holdsOwnSelectable(hexCoords)) return false;
    return hudLayoutNow() === "phone" || !(this.isBareGround(hexCoords) || this.hasBeatenSiteAt(hexCoords));
  }

  /**
   * Nothing stands on the tile (an army, a structure or a site, a crate, the army's own spire), and the selected army's
   * only order there, if any, takes it onto the tile: a move or an explore.
   */
  private isBareGround(hexCoords: HexPosition): boolean {
    const { army, structure } = this.getHexagonEntity(hexCoords);
    if (army || structure || this.hasSiteCardAt(hexCoords) || this.hasBeatenSiteAt(hexCoords)) return false;
    const armyId = this.selectedArmyId();
    if (armyId !== null && this.isArmysSpire(armyId, hexCoords)) return false;
    const path = getLiveWorldmapEntityActions().actionPaths.get(ActionPaths.posKey(hexCoords, true));
    return !path || pinsOrder(path);
  }

  protected handleHexSelection(hexCoords: HexPosition, isMine: boolean, choice?: "ui.select" | "ui.deselect") {
    const contractHexPosition = Position.fromNormalized({ x: hexCoords.col, y: hexCoords.row }).getContract();
    this.interactionAdapter.selectHex({ contractHexPosition, isMine, choice });
  }

  /**
   * The holds that act: a site's (an adjacent Shrine or Well used, a spire's depth choice), a transfer to the player's
   * own army or holding beside the army (its tap selects it instead) and, with the realm selected, a lit tile beside
   * it, which opens Deploy aimed there (owner, 26 October 2026: "When I touch the realm and long press a tile it should
   * deploy an army on that tile"). Other phone holds show the tile's facts.
   */
  private hasHoldAction(hexCoords: HexPosition): boolean {
    const { selectedEntityId, actionPaths } = getLiveWorldmapEntityActions();
    if (selectedEntityId === null || selectedEntityId === undefined) return false;
    const path = actionPaths.get(ActionPaths.posKey(hexCoords, true));
    const action = path && ActionPaths.getActionType(path);
    return (
      action === ActionType.UseSite ||
      action === ActionType.EnterDepth ||
      action === ActionType.CreateArmy ||
      action === ActionType.Help
    );
  }

  protected onHexagonRightClick(event: MouseEvent, hexCoords: HexPosition | null): void {
    if (hexCoords && isTouchHold(event) && this.hudCarriesOrderVerb() && !this.hasHoldAction(hexCoords)) {
      this.showTileFacts(hexCoords);
      return;
    }
    if (!canIssueOrders()) return;
    // Check if account exists before allowing actions
    const account = useAccountStore.getState().account;

    if (!hexCoords) {
      return;
    }

    const { structure } = this.getHexagonEntity(hexCoords);
    const { selectedEntityId, actionPaths } = getLiveWorldmapEntityActions();
    const clickedHexKey = ActionPaths.posKey(hexCoords, true);
    const isMineStructure = structure?.owner !== undefined ? isAddressEqualToAccount(structure.owner) : false;

    this.logInteractionDebug("right_click_received", {
      hexCoords,
      clickedHexKey,
      hasAccount: Boolean(account),
      isMineStructure,
      ...this.getInteractionDebugSnapshot(),
    });

    const orderAtTarget = selectedEntityId !== null && selectedEntityId !== undefined && actionPaths.has(clickedHexKey);
    if (orderAtTarget || !structure || !isMineStructure) {
      this.pointerOrderTip.take();
      if (actionPaths.has(clickedHexKey) || isTouchHold(event)) this.actAtHex(hexCoords);
      else if (!this.answerTapWithSelectedOrder(hexCoords)) this.sayWhyRefused(hexCoords);
      return;
    }
    this.logInteractionDebug("opening_owned_structure_context_menu", {
      structureId: structure.id,
      hexCoords,
      ...this.getInteractionDebugSnapshot(),
    });
    this.interactionAdapter.openOwnedStructureContextMenu({ event, structure, hexCoords });
  }

  /**
   * With an army selected, a tap previews its order or opens its site card. A second tap on a phone's pinned movement
   * order sends it; attacks and site cards keep their own confirmation. On a phone, with the realm selected, a lit tile
   * beside it opens Deploy aimed there, and another lit tile aims it again. False leaves the tile its own tap.
   */
  private answerTapWithSelectedOrder(hexCoords: HexPosition): boolean {
    if (!canIssueOrders()) return false;
    const { selectedEntityId, actionPaths } = getLiveWorldmapEntityActions();
    if (selectedEntityId === null || selectedEntityId === undefined) return false;
    if (this.queuesNextOrder(selectedEntityId, hexCoords)) return true;
    const key = ActionPaths.posKey(hexCoords, true);
    const path = actionPaths.get(key);
    const { army, structure } = this.getHexagonEntity(hexCoords);
    const otherArmy = this.isFrontierHud() && army !== undefined && !isAddressEqualToAccount(army.owner);
    const pinned = getLiveWorldmapEntityActions().hoveredHex;
    const order = orderOnTap({
      path,
      armySelected: this.worldSpatialProjection.getArmy(selectedEntityId) !== undefined,
      site:
        (structure !== undefined && this.isStandingExpeditionSite(structure.id)) ||
        otherArmy ||
        this.hasSiteCardAt(hexCoords),
      // An army of the player's standing on the spire is selected by the tap, as on any site.
      ownSpire: this.isArmysSpire(selectedEntityId, hexCoords) && !this.holdsOwnSelectable(hexCoords),
      onPhone: hudLayoutNow() === "phone",
      refused: this.refusalAt(hexCoords),
      hud: this.hudCarriesOrderVerb()
        ? {
            pinned: pinned?.col === hexCoords.col && pinned.row === hexCoords.row,
            refused: this.orderRefusals.has(key) || this.isDarkBeyondReach(hexCoords),
          }
        : undefined,
    });
    if (order === "go") {
      this.actAtHex(hexCoords);
    } else if (order === "why") {
      this.showTileFacts(hexCoords);
      if (this.isDarkBeyondReach(hexCoords))
        this.sayRefusalTo(this.selectedArmyId(), hexCoords, () => words.orderRefusal[BEYOND_REACH.reason]);
      return true;
    } else if (order === "pin" && !this.hudCarriesOrderVerb()) {
      this.openOrderPreview(hexCoords);
    } else if (order === "pin") {
      // The tile becomes the order's target: its path and costs show, and the HUD's verb runs it.
      if (this.hasBeatenSiteAt(hexCoords)) this.openTargetCardForSelectedArmy(contractHexOf(hexCoords));
      else this.putAwayTheActedOnTile(selectedEntityId);
      // The HUD's bar is the order's preview, in one row; the same tile tapped again sends it.
      this.state.updateEntityActionHoveredHex(hexCoords);
      return true;
    } else if (order === "attack") {
      const attack = path ?? this.attackPathTo(hexCoords, selectedEntityId);
      if (attack) this.onArmyAttack(attack, selectedEntityId);
    } else if (order === "refused") {
      this.sayWhyRefused(hexCoords);
      return true;
    } else if (order === "deploy" && path) {
      this.onArmyCreate(path, selectedEntityId);
    } else if (order === "site-card") {
      this.openTargetCardForSelectedArmy(contractHexOf(hexCoords));
    }
    // The preview has the tile now; its name on the tooltip would only sit over it.
    if (order !== null) this.pointerOrderTip.take();
    return order !== null;
  }

  /**
   * Why the rules gave the selected army no order at this tile: an attack it lacks the stamina for, or another order.
   * None where they said nothing, or where the tile holds the player's own army or holding, whose click selects it.
   */
  private refusalAt(hexCoords: HexPosition): "attack" | "order" | undefined {
    const refusal = this.refusalOf(hexCoords);
    if (!refusal || this.holdsOwnSelectable(hexCoords)) return undefined;
    return refusal.reason === "stamina" && actorOnHex(this.getHexagonEntity(hexCoords)) ? "attack" : "order";
  }

  /**
   * Why the selected army has no order at this tile: the planner's reason, or, on a tile its routes never reached, that
   * the tile is beyond its reach. None where it has an order, or where no army is selected.
   */
  private refusalOf(hexCoords: HexPosition): OrderRefusal | undefined {
    const key = ActionPaths.posKey(hexCoords, true);
    const planned = this.orderRefusals.get(key);
    if (planned) return planned;
    if (this.selectedArmyId() === null || getLiveWorldmapEntityActions().actionPaths.has(key)) return undefined;
    return BEYOND_REACH;
  }

  private isDarkBeyondReach(hexCoords: HexPosition): boolean {
    const { army, structure } = this.getHexagonEntity(hexCoords);
    if (army || structure) return false;
    const isExplored = this.exploredTiles.get(hexCoords.col)?.has(hexCoords.row) === true;
    return !isExplored && this.refusalOf(hexCoords) === BEYOND_REACH;
  }

  /** The attack the rules refused for stamina, as they would have drawn it: from the army's tile to the target's. */
  private attackPathTo(hexCoords: HexPosition, armyId: ID): ActionPath[] | undefined {
    const from = this.worldSpatialProjection.getArmy(armyId)?.hexCoords;
    if (!from) return undefined;
    const to = contractHexOf(hexCoords);
    return [
      { hex: { col: from.col, row: from.row }, actionType: ActionType.Move },
      { hex: to, actionType: ActionType.Attack },
    ];
  }

  /**
   * Where the HUD carries no verb (a desktop), a tap on a tile the army can explore or move to opens that order's
   * preview at the tile, as a tap on a target opens the attack's: its cost and its verb, which sends it as the
   * right-click does.
   */
  private openOrderPreview(hexCoords: HexPosition): void {
    const army = this.selectedArmyId();
    const tip = this.nameOrderAt(hexCoords);
    if (army === null || !tip) return;
    const shown: PreviewedOrder = { army, hex: hexCoords, tip };
    this.previewedOrder = shown;
    this.openTargetActionSurface(contractHexOf(hexCoords), {
      id: ORDER_PREVIEW_SURFACE,
      content: <OrderPreview tip={tip} onSend={() => this.sendPreviewedOrder(shown)} />,
    });
  }

  private sayRefusalTo(armyId: ID | null, hexCoords: HexPosition, reasonNow: () => string | null): void {
    this.pointerOrderTip.sayRefusal(hexCoords, () => (this.selectedArmyId() === armyId ? reasonNow() : null));
  }

  private sayWhyRefused(hexCoords: HexPosition): void {
    const armyId = this.selectedArmyId();
    if (armyId === null) return;
    this.sayRefusalTo(armyId, hexCoords, () => {
      const refusal = this.refusalOf(hexCoords);
      const why = refusal && this.nameOrderAt(hexCoords, refusal);
      return why ? rankedText(why.line) : null;
    });
  }

  /** The preview's verb sends the order the player read, and only while it still is the army's order at that tile. */
  private sendPreviewedOrder(shown: PreviewedOrder): void {
    if (this.holdsPreviewedOrder(shown)) this.actAtHex(shown.hex);
  }

  private holdsPreviewedOrder(shown: PreviewedOrder): boolean {
    if (this.selectedArmyId() !== shown.army) return false;
    const now = this.nameOrderAt(shown.hex);
    return (
      now !== null &&
      rankedText(now.line) === rankedText(shown.tip.line) &&
      (now.cost && rankedText(now.cost)) === (shown.tip.cost && rankedText(shown.tip.cost))
    );
  }

  /**
   * The open preview closes once its order no longer holds (a reveal turned the explore into a move, another army was
   * selected, the cost changed, the tile left the army's reach): a verb never sends another order than it names.
   */
  private closeStaleOrderPreview(): void {
    const shown = this.previewedOrder;
    if (!shown) return;
    const popover = usePopoverStore.getState();
    if (popover.surface?.id === ORDER_PREVIEW_SURFACE && this.holdsPreviewedOrder(shown)) return;
    this.previewedOrder = null;
    if (popover.surface?.id === ORDER_PREVIEW_SURFACE) popover.closeSurface();
  }

  /** What the selected army's orders read changed: the line under the pointer and the open preview read them again. */
  private sayOrdersAgain(): void {
    this.pointerOrderTip.refresh();
    this.closeStaleOrderPreview();
  }

  /**
   * Runs the selected army's order at this tile: the HUD's verb for a pinned order, or a right-click (a long-press)
   * with no preview. An attack, a help, spire travel, a depth's entry and deploy open their own surface from either.
   */
  private actAtHex(hexCoords: HexPosition) {
    const account = useAccountStore.getState().account;
    const { selectedEntityId, actionPaths } = getLiveWorldmapEntityActions();
    if (selectedEntityId != null && this.queuesNextOrder(selectedEntityId, hexCoords)) return;
    const clickedHexKey = ActionPaths.posKey(hexCoords, true);
    if (selectedEntityId !== null && selectedEntityId !== undefined && actionPaths.size > 0 && hexCoords) {
      const actionPathLookup = resolveEntityActionPathLookup({
        hasSelectedEntity: true,
        clickedHexKey,
        actionPaths,
        actionPathsTransitionToken: this.actionPathsTransitionToken,
        latestTransitionToken: this.chunkTransitionToken,
      });

      if (actionPathLookup.shouldClearStaleSelection) {
        this.logInteractionDebug("replanning_stale_orders_after_right_click", {
          hexCoords,
          clickedHexKey,
          ...this.getInteractionDebugSnapshot(),
        });
        // The orders were planned before the map last moved: an army's are planned again and the click acts on them.
        if (this.planArmyOrdersAgain(selectedEntityId)) this.actAtHex(hexCoords);
        else if (this.selectedArmyId() === null) this.clearEntitySelection();
        return;
      }

      if (actionPathLookup.actionPath && account) {
        if (refusedBeforePlay()) return;
        const actionPath = actionPathLookup.actionPath;
        const actionType = ActionPaths.getActionType(actionPath);

        // Only validate army availability for army-specific actions
        const armyActions = [ActionType.Explore, ActionType.Move, ActionType.Attack, ActionType.UseSite];
        const isArmySelection = this.worldSpatialProjection.getArmy(selectedEntityId) !== undefined;
        if (actionType && armyActions.includes(actionType) && isArmySelection) {
          // The army isn't drawn in the map's view now (a chunk on its way): no order, and the army stays selected.
          if (this.armyManager && !this.armyManager.isArmySelectable(selectedEntityId)) return;
        }

        if (actionType === ActionType.Explore || actionType === ActionType.Move) {
          this.onArmyMovement(actionPath, selectedEntityId);
        } else if (actionType === ActionType.Attack) {
          this.onArmyAttack(actionPath, selectedEntityId);
        } else if (actionType === ActionType.Help) {
          this.onArmyHelp(actionPath, selectedEntityId);
        } else if (actionType === ActionType.UseSite) {
          this.onSiteUse(actionPath, selectedEntityId);
        } else if (actionType === ActionType.CreateArmy) {
          this.onArmyCreate(actionPath, selectedEntityId);
        } else if (actionType === ActionType.EnterDepth) {
          // The depth is the player's choice: the spire's card, with this army, offers each one.
          this.openTargetCardForSelectedArmy(actionPath[actionPath.length - 1].hex);
        }
        this.logInteractionDebug("action_executed_from_right_click", {
          ...this.getInteractionDebugSnapshot(),
          actionType,
          selectedEntityId,
          clickedHexKey,
          actionPathLength: actionPath.length,
        });
        return;
      }

      this.logInteractionDebug("no_action_path_resolved_for_right_click", {
        hexCoords,
        clickedHexKey,
        hasAccount: Boolean(account),
        actionPathFound: Boolean(actionPathLookup.actionPath),
        ...this.getInteractionDebugSnapshot(),
      });
    }
  }

  /**
   * A tap for an army whose last order is still in flight becomes its next order (worldmap-next-order), where the HUD's
   * order bar can show it, except on a tile holding the player's own army or structure, whose tap still selects it.
   */
  private queuesNextOrder(entityId: ID, hexCoords: HexPosition): boolean {
    if (!this.hudCarriesOrderVerb() || !this.hasOrderInFlight(entityId) || this.holdsOwnSelectable(hexCoords)) {
      return false;
    }
    queueNextOrder(entityId, hexCoords);
    return true;
  }

  private holdsOwnSelectable(hexCoords: HexPosition): boolean {
    return this.ownSelectionAt(hexCoords) !== null;
  }

  private ownSelectionAt(hexCoords: HexPosition): OwnSelection | null {
    const { army, structure } = this.getHexagonEntity(hexCoords);
    const ownSupplyPost = this.ownSupplyPostAt(hexCoords);
    if (army && isAddressEqualToAccount(army.owner)) return { kind: "army", id: army.id };
    if (ownSupplyPost !== null) return { kind: "supply-post", id: ownSupplyPost };
    if (structure && isAddressEqualToAccount(structure.owner)) return { kind: "structure", id: structure.id };
    return null;
  }

  /**
   * At an order's applied outcome, the order queued behind it runs from where the army now stands, as if confirmed at
   * its tile. It runs only for the army still selected and only where that army now has an order.
   */
  private runNextOrder(entityId: ID): void {
    const { selectedEntityId, nextOrder, actionPaths } = getLiveWorldmapEntityActions();
    if (nextOrder?.entityId !== entityId) return;
    if (selectedEntityId !== entityId) {
      dropNextOrder("not-selected", entityId);
      return;
    }
    if (!actionPaths.has(ActionPaths.posKey(nextOrder.hex, true))) {
      dropNextOrder("out-of-reach", entityId);
      toast.info(words.orderOutOfReach);
      return;
    }
    const hex = takeNextOrder(entityId);
    if (hex) this.actAtHex(hex);
  }

  private onArmyMovement(actionPath: ActionPath[], selectedEntityId: ID) {
    if (actionPath.length > 0 && this.hasOrderInFlight(selectedEntityId)) {
      toast.info(words.orderBusy);
      this.state.updateEntityActionHoveredHex(null);
      this.clearMovementActionOptionsForSelectedArmy(selectedEntityId);
      return;
    }

    const actionType = ActionPaths.getActionType(actionPath);
    const movementStamina = this.resolveMovementStaminaForAction({
      entityId: selectedEntityId,
      actionPath,
      timestamp: getBlockTimestamp().currentDefaultTick,
    });

    if (actionPath.length > 0 && !movementStamina.canAfford) {
      this.logBlockedMovementStamina({
        entityId: selectedEntityId,
        actionType,
        actionPath,
        movementStamina,
      });
      toast.error(
        staminaShortfall(movementStamina.currentStamina, movementStamina.staminaCost, movementStamina.staminaWait),
      );
      this.state.updateEntityActionHoveredHex(null);
      return;
    }

    if (actionPath.length > 0) {
      playUnitCommandSoundForWorldmapAction(actionType, this.selectedArmyRow()?.troops.category);
      if (actionType === ActionType.Move || actionType === ActionType.Explore) {
        this.armyManager.expectOrderedRoute(selectedEntityId, {
          hexes: actionPath.map(({ hex }) => Position.fromContract({ x: hex.col, y: hex.row })),
        });
      }

      const targetHex = actionPath[actionPath.length - 1].hex;
      const exploreLatencyActionId =
        actionType === ActionType.Explore
          ? beginClientActionLatency({
              operation: "explore_reveal",
              surface: "worldmap",
              entityId: selectedEntityId,
              targetHex: { col: targetHex.col, row: targetHex.row },
            })
          : null;
      const key = this.resolveContractHexKey(targetHex);
      if (exploreLatencyActionId) {
        this.pendingExploreLatencyActions.set(selectedEntityId, { actionId: exploreLatencyActionId, targetKey: key });
      }
      // Keep the destination selected while the order is submitted.
      if (exploreLatencyActionId) {
        recordClientActionPhase(exploreLatencyActionId, "ghost_rendered");
      }
      this.clearMovementActionOptionsForSelectedArmy(selectedEntityId);
      this.installPendingMovementVisualLifecycle({ entityId: selectedEntityId });
      recordArmyMovementLatencyPhase({
        phase: "move_requested",
        source: "worldmap",
        entityId: selectedEntityId,
        details: {
          actionType,
          targetCol: targetHex.col,
          targetRow: targetHex.row,
        },
      });
      if (actionType === ActionType.Explore) {
        recordArmyMovementLatencyPhase({
          phase: "explore_intent_queued",
          source: "worldmap",
          entityId: selectedEntityId,
          details: {
            targetCol: targetHex.col,
            targetRow: targetHex.row,
          },
        });
        recordArmyMovementLatencyPhase({
          phase: "explore_submit_started",
          source: "worldmap",
          entityId: selectedEntityId,
        });
      }

      const sendMovement = () => {
        const sent = requireActiveGameClient().actions.moveArmy({
          explorerId: selectedEntityId,
          path: actionPath,
        });
        this.recordMovementSubmission(sent, { entityId: selectedEntityId, actionType, exploreLatencyActionId });
        return sent;
      };
      const order = {
        order: actionType === ActionType.Explore ? "explore" : "move",
        to: sceneHexOf(targetHex),
      } as const;
      sendSelectedArmyTravel(selectedEntityId, order, sendMovement, {
        applied: () => this.runNextOrder(selectedEntityId),
        refused: (error) => {
          dropNextOrder("refused", selectedEntityId);
          if (exploreLatencyActionId) recordClientActionFailed(exploreLatencyActionId, error);
          this.pendingExploreLatencyActions.delete(selectedEntityId);
          this.disposePendingMovementVisualLifecycle(selectedEntityId);
          toast.failed(error, words.orderNotSent);
          const reason = extractReadableErrorMessage(error, words.orderNotSent);
          this.sayRefusalTo(selectedEntityId, order.to, () => reason);
        },
      });
      return;
    }
  }

  /** The latency record of a move's send and of Herald's status for it; the order's outcome is not decided here. */
  private recordMovementSubmission(
    sent: Promise<SentCommand>,
    order: { entityId: ID; actionType: ActionType | undefined; exploreLatencyActionId: string | null },
  ): void {
    const { entityId, actionType, exploreLatencyActionId } = order;
    void sent
      .then((command) => {
        const txHash = sentTransactionHash(command);
        recordArmyMovementLatencyPhase({ phase: "tx_response_received", source: "worldmap", entityId, txHash });
        if (actionType === ActionType.Explore) {
          if (exploreLatencyActionId) recordClientActionSubmitted(exploreLatencyActionId, txHash);
          recordArmyMovementLatencyPhase({ phase: "explore_tx_hash_received", source: "worldmap", entityId, txHash });
        }
        recordArmyMovementLatencyPhase({ phase: "tx_submitted", source: "worldmap", entityId, txHash });
        return requireActiveGameSyncRuntime().waitForTransaction(txHash);
      })
      .then((transaction) => {
        if (transaction.status === "PRE_CONFIRMED") recordClientActionPreConfirmed(transaction.hash);
        recordArmyMovementLatencyPhase({
          phase: "tx_confirmed",
          source: "worldmap",
          entityId,
          txHash: transaction.hash,
        });
        if (actionType === ActionType.Explore) {
          recordArmyMovementLatencyPhase({ phase: "explore_next_safe_unblocked", source: "worldmap", entityId });
        }
      })
      // A send that failed or a status wait that ended has nothing to time; untilApplied reports the outcome.
      .catch(() => {});
  }

  private onArmyAttack(actionPath: ActionPath[], selectedEntityId: ID) {
    const selectedPath = actionPath.map((path) => path.hex);

    const targetHex = selectedPath[selectedPath.length - 1];
    const target = actorOnHex(this.getHexagonEntity(sceneHexOf(targetHex)));
    if (!target) return;
    const selected = this.getHexagonEntity(sceneHexOf(selectedPath[0]));
    if (this.confirmsAttackOnTileCard(target, selected.army !== undefined)) {
      this.openTargetCardForSelectedArmy(targetHex);
      return;
    }

    const attackerSummary = {
      type: selected.army ? ActorType.Explorer : ActorType.Structure,
      id: selectedEntityId,
      hex: Position.fromContract({ x: selectedPath[0].col, y: selectedPath[0].row }).getContract(),
      alt: activeMapLayer(),
    };
    const targetSummary = {
      ...target,
      hex: Position.fromContract({ x: targetHex.col, y: targetHex.row }).getContract(),
      alt: activeMapLayer(),
    };

    this.quickAttackTile = targetHex;
    this.openTargetActionSurface(targetHex, {
      id: QUICK_ATTACK_SURFACE,
      content: <QuickAttackPreview attacker={attackerSummary} target={targetSummary} />,
    });
    // The preview popup is now the confirm step. Clear only the hovered hex so
    // the "right-click to confirm" action panel (gated on hoveredHex) hides —
    // this is the same minimal call onArmyMovement makes, so the army stays
    // selected and the action-path state machine is left intact (unlike
    // clearEntitySelection, which reset it and broke movement/exploration).
    this.state.updateEntityActionHoveredHex(null);
  }

  private confirmsAttackOnTileCard(target: { type: ActorType; id: ID }, attackerIsArmy: boolean): boolean {
    return attackConfirmsOnTileCard({
      frontier: this.isFrontierHud(),
      standingSite: this.isStandingExpeditionSite(target.id),
      attackerIsArmy,
      targetIsArmy: target.type === ActorType.Explorer,
    });
  }

  /**
   * The army's selection back on its own tile: the card of the tile it acted on before (a target's, a transfer's) goes,
   * so a new order pinned elsewhere is the one answer on screen (audit 10-27, phone: "shows two answers at once").
   */
  private putAwayTheActedOnTile(armyId: ID): void {
    if (selectedArmyTarget()) this.state.selectOnMap({ kind: "army", entityId: armyId, tile: "own" });
  }

  /** The target's tile card with the selected army kept as its actor: the forecast and Attack, or what the army lacks. */
  private openTargetCardForSelectedArmy(siteHex: HexPosition): void {
    const armyId = getLiveWorldmapEntityActions().selectedEntityId;
    this.state.selectOnMap(
      armyId === null ? { kind: "hex", hex: siteHex } : { kind: "army", entityId: armyId, tile: siteHex },
    );
    this.state.updateEntityActionHoveredHex(null);
  }

  /** Whether the normalized tile is the army's realm's spire, as the map draws it today. */
  private isArmysSpire(armyId: ID, hexCoords: HexPosition): boolean {
    const spire = armyRealmSpire(
      this.game.store,
      configManager.getActiveGameId(),
      safeInteger(armyId),
      getBlockTimestamp().currentBlockTimestamp,
    );
    const contract = Position.fromNormalized({ x: hexCoords.col, y: hexCoords.row }).getContract();
    return spire !== null && spire.col === contract.x && spire.row === contract.y;
  }

  private isStandingExpeditionSite(entityId: ID): boolean {
    const site = this.game.store.get("ExpeditionSite", {
      game_id: configManager.getActiveGameId(),
      entity_id: safeInteger(entityId),
    });
    return site !== undefined && !site.clear;
  }

  private onArmyCreate(actionPath: ActionPath[], selectedEntityId: ID) {
    const selectedPath = actionPath.map((path) => path.hex);
    const targetHex = selectedPath[selectedPath.length - 1];
    const direction = getDirectionBetweenAdjacentHexes(
      { col: selectedPath[0].col, row: selectedPath[0].row },
      { col: targetHex.col, row: targetHex.row },
    );

    if (direction === undefined || direction === null) return;

    const normalized = Position.fromContract({ x: targetHex.col, y: targetHex.row }).getNormalized();
    const point = projectHexToScreen({ col: normalized.x, row: normalized.y }, this.camera);
    openArmyDeployment(
      { direction, structureId: selectedEntityId, isExplorer: true },
      {
        anchor: { left: point.x, right: point.x, top: point.y, bottom: point.y },
        mapClick: { reanchor: (event) => this.reanchorArmyDeployment(event) },
      },
    );
  }

  private openTargetActionSurface(targetHex: HexPosition, surface: { id: string; content: ReactNode }): void {
    if (!canIssueOrders()) return;
    const normalized = Position.fromContract({ x: targetHex.col, y: targetHex.row }).getNormalized();
    const point = projectHexToScreen({ col: normalized.x, row: normalized.y }, this.camera);
    usePopoverStore.getState().openSurface({
      ...surface,
      anchor: { left: point.x, right: point.x, top: point.y, bottom: point.y },
      mapClick: { reanchor: (event) => this.reanchorMapActionPreview(event) },
    });
  }

  private getMapActionAtPointer(event: PointerEvent): { path: ActionPath[]; selectedEntityId: ID } | null {
    if (
      !canIssueOrders() ||
      this.actionPathsTransitionToken === null ||
      this.actionPathsTransitionToken !== this.chunkTransitionToken
    )
      return null;
    const canvas = event.target;
    if (!(canvas instanceof HTMLCanvasElement) || canvas.id !== "main-canvas") return null;
    const rect = canvas.getBoundingClientRect();
    const raycaster = new Raycaster();
    raycaster.setFromCamera(
      new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((event.clientY - rect.top) / rect.height) * 2,
      ),
      this.camera,
    );
    const hex = this.pickPointerHex(raycaster)?.hexCoords;
    const { selectedEntityId, actionPaths } = getLiveWorldmapEntityActions();
    if (!hex || selectedEntityId === null || selectedEntityId === undefined) return null;
    const path = actionPaths.get(ActionPaths.posKey(hex, true));
    return path ? { path, selectedEntityId } : null;
  }

  private reanchorArmyDeployment(event: PointerEvent): boolean {
    const action = this.getMapActionAtPointer(event);
    if (!action || ActionPaths.getActionType(action.path) !== ActionType.CreateArmy) return false;
    this.onArmyCreate(action.path, action.selectedEntityId);
    return true;
  }

  private reanchorMapActionPreview(event: PointerEvent): boolean {
    const action = this.getMapActionAtPointer(event);
    const type = action && ActionPaths.getActionType(action.path);
    if (!action || event.button !== 2 || (type !== ActionType.Attack && type !== ActionType.Help)) return false;
    const { path, selectedEntityId } = action;
    if (type === ActionType.Attack) this.onArmyAttack(path, selectedEntityId);
    else this.onArmyHelp(path, selectedEntityId);
    return true;
  }

  // actionPath is not normalized
  private onArmyHelp(actionPath: ActionPath[], selectedEntityId: ID) {
    const selectedPath = actionPath.map((path) => path.hex);
    const targetHex = selectedPath[selectedPath.length - 1];
    const selectedHex = selectedPath[0];
    const selected = this.getHexagonEntity(sceneHexOf(selectedHex));
    const target = this.getHexagonEntity(sceneHexOf(targetHex));
    const targetActor = actorOnHex(target);
    if (!targetActor) return;
    // Frontier's troops between two armies, and from the realm to its army beside it, are the HUD's own cards
    // (TransferTroopsSheet, ReinforceSheet), where the map's cards stand.
    if (this.isFrontierHud() && selected.army && target.army) {
      this.openTargetCardForSelectedArmy(targetHex);
      return;
    }
    if (this.isFrontierHud() && (selected.structure || this.isOwnSupplyPost(selectedEntityId)) && target.army) {
      this.state.selectOnMap({ kind: "structure", entityId: selectedEntityId, tile: targetHex });
      this.state.updateEntityActionHoveredHex(null);
      return;
    }
    const viewer = accountAddress();
    const isTargetMine = isViewerOwner(target.army?.owner, viewer) || isViewerOwner(target.structure?.owner, viewer);
    const isSelectedMine =
      isViewerOwner(selected.army?.owner, viewer) || isViewerOwner(selected.structure?.owner, viewer);

    this.openTargetActionSurface(targetHex, {
      id: "help",
      content: (
        <HelpModal
          selected={{
            type: selected.army ? ActorType.Explorer : ActorType.Structure,
            id: selectedEntityId,
            hex: Position.fromContract({ x: selectedHex.col, y: selectedHex.row }).getContract(),
          }}
          target={{
            ...targetActor,
            hex: Position.fromContract({ x: targetHex.col, y: targetHex.row }).getContract(),
          }}
          allowBothDirections={isTargetMine && isSelectedMine}
        />
      ),
    });
  }

  private onStructureSelection(selectedEntityId: ID, hexCoords?: HexPosition) {
    this.state.selectOnMap({ kind: "structure", entityId: selectedEntityId });

    if (!hexCoords) return;

    const post = this.isOwnSupplyPost(selectedEntityId);
    if (!post) this.showSelectedStructure(selectedEntityId, hexCoords);

    const structureData = this.game.store.get("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: selectedEntityId,
    });
    const viewer = accountAddress();

    const canIssueStructureOrders =
      canIssueOrders() && (post || Boolean(structureData && isAddressEqualToAccount(structureData.owner)));
    if (viewer === null || !canIssueStructureOrders) {
      this.updateEntityActionPaths(new Map());
      this.highlightHexManager.highlightHexes([]);
      return;
    }

    const actionPaths = post
      ? this.ordersBesideSupplyPost(contractHexOf(hexCoords), viewer)
      : this.deployShown?.order.structureId === Number(selectedEntityId) && structureData
        ? this.deployTilesOf(structureData)
        : this.ordersBesideStructure(selectedEntityId, viewer);
    this.updateEntityActionPaths(actionPaths.getPaths());
    this.highlightHexManager.highlightHexes(actionPaths.getHighlightDescriptors());
    this.markOrderTarget();

    this.applyContextualHoverPalette(this.previouslyHoveredHex ?? null);
  }

  private frameDeployOverKeyboard(): void {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return;
    const order = this.deployShown?.order;
    const tile = order ? this.deployTileOf(order.structureId) : null;
    if (!tile) return;
    void this.frameOnOpenMap([Position.fromNormalized({ x: tile.col, y: tile.row })], "keyboard");
  }

  private showDeployOrder(order: DeployOnMap): void {
    const shown = this.deployShown;
    if (!order) {
      this.deployShown = null;
      if (shown && getLiveWorldmapEntityActions().selectedEntityId === shown.order.structureId) {
        const realm = shown.selectedForIt ? undefined : this.getStructureHexPosition(shown.order.structureId);
        // A holding the player had selected keeps its own orders back; one the map selected for the sheet goes.
        if (realm) this.onStructureSelection(shown.order.structureId, realm);
        else this.clearEntitySelection();
      }
      this.markOrderTarget();
      return;
    }
    const realm = this.getStructureHexPosition(order.structureId);
    if (!realm) return;
    const opening = shown?.order.structureId !== order.structureId;
    const selectedForIt = opening
      ? getLiveWorldmapEntityActions().selectedEntityId !== order.structureId
      : (shown?.selectedForIt ?? false);
    this.deployShown = { order, selectedForIt };
    this.onStructureSelection(order.structureId, realm);
    this.markOrderTarget();
  }

  /** A selected holding's orders on the tiles beside it: a deploy only onto a tile the ring holds open. */
  private ordersBesideStructure(structureId: ID, viewer: ContractAddress): ActionPaths {
    const actionPaths = requireActiveGameClient().actions.structurePaths({
      structureId,
      armyHexes: this.buildProjectedArmyActionIndex(),
      exploredHexes: this.buildProjectedExploredTileIndex(),
      playerAddress: viewer,
    });
    for (const [key, path] of actionPaths.getPaths()) {
      const destination = path[path.length - 1].hex;
      if (ActionPaths.getActionType(path) === ActionType.CreateArmy && !isOpenSpawnHex(this.occupierAt(destination))) {
        actionPaths.getPaths().delete(key);
      }
    }
    return actionPaths;
  }

  private ordersBesideSupplyPost(post: HexPosition, viewer: ContractAddress): ActionPaths {
    return new StructureActionManager().findActionPaths(
      post,
      this.buildProjectedArmyActionIndex(),
      this.buildProjectedExploredTileIndex(),
      viewer,
      () => true,
      false,
    );
  }

  private ownSupplyPostAt(hexCoords: HexPosition): ID | null {
    const { col, row } = contractHexOf(hexCoords);
    const tile = getTileAt(this.game.store, activeMapLayer(), col, row);
    if (tile?.occupier_type !== TileOccupier.SupplyPost) return null;
    return this.isOwnSupplyPost(tile.occupier_id) ? safeInteger(tile.occupier_id) : null;
  }

  private isOwnSupplyPost(entityId: ID | bigint): boolean {
    const gameId = configManager.getActiveGameId();
    const site = this.game.store.get("ExpeditionSite", { game_id: gameId, entity_id: entityId });
    const realm = site?.clear
      ? this.game.store.get("Structure", { game_id: gameId, entity_id: site.clear.home_id })
      : undefined;
    return (
      site !== undefined &&
      realm !== undefined &&
      isAddressEqualToAccount(realm.owner) &&
      isSupplyPost(this.game.store, site, realm.entity_id, getBlockTimestamp().currentDefaultTick)
    );
  }

  /** The tiles a shown deploy order can step out on, read as its sheet reads them (spawnRing over the same tiles). */
  private deployTilesOf(structure: NativeRows["Structure"]): ActionPaths {
    const home = structureMapPosition(this.game.store, structure);
    if (!home) return new ActionPaths();
    return deployOrderPaths(
      { col: home.x, row: home.y },
      spawnRing(this.game.store, structure, (hex) => this.occupierAt(hex)),
    );
  }

  /** Who stands on a contract hex, as the map's tiles hold it; undefined while it is unexplored. */
  private occupierAt(hex: HexPosition): number | undefined {
    const tile = this.worldSpatialProjection.getTileAtHex({ ...hex, alt: activeMapLayer() });
    return tile ? safeInteger(tile.occupierId) : undefined;
  }

  /** The tile the shown deploy order steps out on, as the lit tiles name it; none for another structure or no order. */
  private deployTileOf(structureId: ID): HexPosition | null {
    const order = this.deployShown?.order;
    if (!order || order.structureId !== Number(structureId) || order.direction === null) return null;
    const structure = this.worldSpatialProjection.getStructure(structureId);
    const tile =
      structure &&
      getNeighborHexes(structure.hexCoords.col, structure.hexCoords.row).find(
        (neighbor) => neighbor.direction === order.direction,
      );
    return tile ? { col: tile.col - FELT_CENTER(), row: tile.row - FELT_CENTER() } : null;
  }

  private showSelectedStructure(structureId: ID, hex: HexPosition): void {
    this.state.setStructureEntityId(structureId, {
      worldMapPosition: Position.fromNormalized({ x: hex.col, y: hex.row }),
      spectator: !canIssueOrders(),
    });
  }

  private installPendingMovementVisualLifecycle(input: { entityId: ID }): void {
    const { entityId } = input;

    this.disposePendingMovementVisualLifecycle(entityId);

    const disposeMovementStart = this.armyManager.onMovementStart(entityId, () => {
      recordArmyMovementLatencyPhase({
        phase: "movement_started",
        source: "worldmap",
        entityId,
      });
    });
    const disposeMovementComplete = this.armyManager.onMovementComplete(entityId, () => {
      recordArmyMovementLatencyPhase({
        phase: "movement_completed",
        source: "worldmap",
        entityId,
      });
      this.disposePendingMovementVisualLifecycle(entityId);
    });
    const disposeMovementVisualCancel = this.armyManager.onMovementVisualCancel(entityId, () => {
      this.disposePendingMovementVisualLifecycle(entityId);
    });

    this.pendingArmyMovementVisualLifecycleDisposers.set(entityId, () => {
      disposeMovementStart();
      disposeMovementComplete();
      disposeMovementVisualCancel();
      this.pendingArmyMovementVisualLifecycleDisposers.delete(entityId);
    });
  }

  private disposePendingMovementVisualLifecycle(entityId: ID): void {
    const dispose = this.pendingArmyMovementVisualLifecycleDisposers.get(entityId);
    if (!dispose) {
      return;
    }

    dispose();
  }

  private resolveMovementStaminaForAction(input: {
    entityId: ID;
    actionPath: ActionPath[];
    timestamp: number;
  }): MovementStaminaResolution {
    return resolveMovementStamina({
      actionPath: input.actionPath,
      timestamp: input.timestamp,
      liveTroops: this.resolveLiveExplorerTroopsForMovementStamina(input.entityId),
    });
  }

  private resolveLiveExplorerTroopsForMovementStamina(entityId: ID) {
    const explorer = this.game.store.get("ExplorerTroops", {
      game_id: configManager.getActiveGameId(),
      explorer_id: entityId,
    });
    return explorer ? resolveExplorerTroops(this.game.store, explorer) : null;
  }

  private logBlockedMovementStamina(input: {
    entityId: ID;
    actionType: ActionType | undefined;
    actionPath: ActionPath[];
    movementStamina: MovementStaminaResolution;
  }): void {
    if (!import.meta.env.DEV) {
      return;
    }

    const targetHex = input.actionPath[input.actionPath.length - 1]?.hex;
    console.warn("[worldmap] Blocked army movement for stamina", {
      entityId: input.entityId,
      actionType: input.actionType,
      targetCol: targetHex?.col,
      targetRow: targetHex?.row,
      isExploredMove: input.actionType === ActionType.Move,
      staminaCost: input.movementStamina.staminaCost,
      currentStamina: input.movementStamina.currentStamina,
      source: input.movementStamina.source,
      timestamp: input.movementStamina.timestamp,
      ...input.movementStamina.diagnostics,
    });
  }

  /**
   * Minimum eligibility for an army to act on the worldmap. Used by Tab-cycle
   * and anywhere else we want to pre-filter armies before handing selection to
   * the user — mirrors the gates the right-click action path enforces so the
   * user never lands on a unit that would immediately fail its first submit.
   *
   * An army is "able to act" when:
   *   - The scene knows about it (armyManager.getArmy returns non-nullish).
   *   - It has at least the minimum travel stamina cost — i.e. there's SOME
   *     one-hex action it could perform. Finer-grained stamina is still
   *     enforced at submit by the movement stamina resolver.
   *   - It is not sitting in a battle cooldown (battleTimerLeft > 0).
   */
  private canArmyAct(entityId: ID): boolean {
    const army = this.armyManager.getArmy(entityId);
    if (!army) return false;
    const minStaminaCost = configManager.getMinTravelStaminaCost();
    if (Math.floor(army.currentStamina ?? 0) < Math.floor(minStaminaCost)) return false;
    if ((army.battleTimerLeft ?? 0) > 0) return false;
    return true;
  }

  /** One order at a time: an army takes no order until its last one has its outcome. Its walk never holds it. */
  private hasOrderInFlight(entityId: ID): boolean {
    return inFlight("army", entityId) !== undefined;
  }

  /** An order's outcome frees its army: the one still selected is offered its next orders, where this scene shows. */
  private offerOrdersAtOutcome(entityId: ID): void {
    if (this.sceneManager.getCurrentScene() !== SceneName.WorldMap) return;
    const viewer = accountAddress();
    if (viewer === null) return;
    this.selectedArmyOrders.offer(entityId, viewer);
    if (lessonShownOnMap()?.kind === "explore") this.showTheNextLitTile(entityId);
  }

  private showTheNextLitTile(entityId: ID): void {
    const area = openMapArea({ width: window.innerWidth, height: window.innerHeight });
    const army = this.getArmyDisplayPosition(entityId);
    if (!army || !needsReframing(this.litTilesOnScreen(), area)) return;
    void this.frameOnOpenMap([Position.fromNormalized({ x: army.col, y: army.row })], "show", entityId);
  }

  private litTilesOnScreen(): { x: number; y: number }[] {
    return this.litHexes.map((hex) => projectHexToScreen(hex, this.camera));
  }

  private showMapLesson(lesson: MapLesson | null): void {
    this.lightLessonTarget(lesson);
    this.refreshSelectedArmyOrders();
  }

  private lightLessonTarget(lesson: MapLesson | null): void {
    this.highlightHexManager.setTeachHex(lesson?.kind === "attack" ? sceneHexOf(lesson.tile) : null);
  }

  /** The selected army, while this scene shows it orders: none when switched off, mid chunk switch or spectating. */
  private selectedOrderableArmyId(): ID | null {
    if (this.isSwitchedOff || this.isChunkTransitioning || useUIStore.getState().isSpectating) return null;
    const { selectedEntityId } = getLiveWorldmapEntityActions();
    if (selectedEntityId == null || !this.armyManager.hasArmy(selectedEntityId)) return null;
    return selectedEntityId;
  }

  /** The map under the selected army changed (tiles, occupancy, its own tile): its orders are planned again. */
  private refreshSelectedArmyOrders(): void {
    const entityId = this.selectedOrderableArmyId();
    if (entityId !== null) this.selectedArmyOrders.followMapChange(entityId, this.getArmyOwnerAddress(entityId));
  }

  /**
   * A pan into another chunk keeps the selection. The selected army's orders are planned again for the chunk now
   * shown, or dropped while it stands outside it; the switch that brings it back plans them again.
   */
  private replanSelectedArmyOrdersForChunk(): void {
    const { selectedEntityId } = getLiveWorldmapEntityActions();
    if (selectedEntityId == null) return;
    if (this.selectedOrderableArmyId() !== null) this.refreshSelectedArmyOrders();
    else this.clearMovementActionOptionsForSelectedArmy(selectedEntityId);
  }

  /** Chain time moved: the selected army's orders are planned again once its stamina or food pays for others. */
  private followSelectedArmyReach(): void {
    const entityId = this.selectedOrderableArmyId();
    if (entityId !== null) this.selectedArmyOrders.followConfirmedHead(entityId, this.getArmyOwnerAddress(entityId));
    // A stamina wait counts down even where the orders stay the same.
    this.sayOrdersAgain();
  }

  private hasEligibleArmyForTabCycle(): boolean {
    return this.selectableArmies.some(
      (army) => !this.hasOrderInFlight(army.entityId) && this.canArmyAct(army.entityId),
    );
  }

  /**
   * Plans the selected army's orders again where it stands now; false while the map can't (no army selected, a chunk on
   * its way).
   */
  private planArmyOrdersAgain(selectedEntityId: ID): boolean {
    const viewer = accountAddress();
    if (this.selectedArmyId() !== selectedEntityId || !viewer) return false;
    return (
      this.onArmySelection(selectedEntityId, viewer) && this.actionPathsTransitionToken === this.chunkTransitionToken
    );
  }

  private onArmySelection(
    selectedEntityId: ID,
    playerAddress: ContractAddress,
    options?: { deferDuringChunkTransition?: boolean },
  ): boolean {
    const deferDuringChunkTransition = options?.deferDuringChunkTransition ?? true;

    // Check if army is currently being rendered or is in chunk transition
    if (this.isChunkTransitioning) {
      if (deferDuringChunkTransition) {
        const retrySelection = () => {
          if (this.armyManager.hasArmy(selectedEntityId)) {
            this.onArmySelection(selectedEntityId, playerAddress);
          } else {
            const shouldQueueRecovery =
              !this.isChunkTransitioning && !this.armySelectionRecoveryInFlight.has(selectedEntityId);

            if (import.meta.env.DEV) {
              console.warn(`[Worldmap] Army ${selectedEntityId} not available after chunk switch`);
            }
            if (shouldQueueRecovery) {
              this.queueArmySelectionRecovery(selectedEntityId, playerAddress);
            }
          }
        };

        // Defer selection until chunk switch completes
        if (this.globalChunkSwitchPromise) {
          this.globalChunkSwitchPromise.then(retrySelection);
        } else {
          setTimeout(retrySelection, 0);
        }
      }

      return false;
    }

    // Ensure army is available for selection
    if (!this.armyManager.hasArmy(selectedEntityId)) {
      if (deferDuringChunkTransition && !this.armySelectionRecoveryInFlight.has(selectedEntityId)) {
        this.queueArmySelectionRecovery(selectedEntityId, playerAddress);
      }

      if (import.meta.env.DEV) {
        console.warn(`[Worldmap] Army ${selectedEntityId} not available in current chunk for selection`);
      }

      return false;
    }

    this.state.selectOnMap({ kind: "army", entityId: selectedEntityId, tile: "own" });
    playUnitCommandSound("select", this.selectedArmyRow()?.troops.category);
    this.selectedArmyOrders.offer(selectedEntityId, playerAddress);
    return true;
  }

  /**
   * The selected army's orders, from where the store has it. While its last order is in flight it has none: they are
   * offered again at that order's outcome (offerOrdersAtOutcome), with no second click.
   */
  private offerSelectedArmyOrders(selectedEntityId: ID, playerAddress: ContractAddress): void {
    if (this.hasOrderInFlight(selectedEntityId)) {
      this.clearMovementActionOptionsForSelectedArmy(selectedEntityId);
      return;
    }

    const { currentDefaultTick } = getBlockTimestamp();
    // Paths and the submission freshness guard read the same canonical occupancy.
    const occupancy = this.game.store.entityOccupancy(configManager.getActiveGameId(), selectedEntityId);
    if (!occupancy) {
      if (import.meta.env.DEV) {
        console.error(`[Worldmap] Army ${selectedEntityId} has no TileOccupancy; suppressing action paths`);
      }
      this.clearMovementActionOptionsForSelectedArmy(selectedEntityId);
      return;
    }

    const actionPaths = requireActiveGameClient().actions.armyPaths({
      explorerId: selectedEntityId,
      structureHexes: this.buildProjectedStructureActionIndex(),
      armyHexes: this.buildProjectedArmyActionIndex(),
      exploredHexes: this.buildProjectedExploredTileIndex(),
      currentDefaultTick,
      playerAddress,
    });

    const paths = actionPaths.getPaths();
    const highlightedHexes = actionPaths.getHighlightDescriptors();
    const guidance = lessonGuidance(highlightedHexes, lessonShownOnMap(), (hex) =>
      isNearHome(
        this.game.store.require("SettlementRules", { game_id: configManager.getActiveGameId() }),
        contractHexOf(hex),
      ),
    );

    this.litHexes = guidance.map(({ hex }) => hex);
    publishMapSelection({
      litExplores: () =>
        guidance
          .filter(({ actionType }) => actionType === ActionType.Explore)
          .map(({ hex }) => projectHexToScreen(hex, this.camera)),
    });
    this.updateEntityActionPaths(paths, actionPaths.getRefusals());
    this.highlightHexManager.highlightHexes(highlightedHexes, this.landEdgesOf(selectedEntityId, highlightedHexes));
    this.applyContextualHoverPalette(this.previouslyHoveredHex ?? null);
  }

  private landEdgesOf(armyId: ID, reach: readonly { hex: HexPosition }[]): LandEdgeHex[] {
    const army = this.game.store.get("ExplorerTroops", {
      game_id: configManager.getActiveGameId(),
      explorer_id: armyId,
    });
    if (!army || !configManager.hasBiomeCombatEffects()) return [];
    const standing = this.getArmyDisplayPosition(armyId);
    if (!standing) return [];
    const hexes = landAround(
      standing,
      reach.map(({ hex }) => hex),
    );
    const explored = this.buildProjectedExploredTileIndex();
    return landEdgesFor(army.troops.category, configManager.getFamily(), hexes, (hex) =>
      explored.get(hex.col)?.get(hex.row),
    );
  }

  private buildProjectedExploredTileIndex(): Map<number, Map<number, BiomeType>> {
    const index = new Map<number, Map<number, BiomeType>>();
    this.worldSpatialProjection.getTiles(activeMapLayer()).forEach((tile) => {
      const normalized = Position.fromContract({ x: tile.hexCoords.col, y: tile.hexCoords.row }).getNormalized();
      const row = index.get(normalized.x) ?? new Map<number, BiomeType>();
      row.set(normalized.y, requireBiomeTypeFromId(tile.biome));
      index.set(normalized.x, row);
    });
    return index;
  }

  private buildProjectedArmyActionIndex(): Map<number, Map<number, HexEntityInfo>> {
    const index = new Map<number, Map<number, HexEntityInfo>>();
    this.worldSpatialProjection.getArmies(activeMapLayer()).forEach(({ entityId }) => {
      const position = this.getArmyDisplayPosition(entityId);
      if (!position) return;
      const row = index.get(position.col) ?? new Map<number, HexEntityInfo>();
      row.set(position.row, { id: entityId, owner: this.getArmyOwnerAddress(entityId) });
      index.set(position.col, row);
    });
    return index;
  }

  private buildProjectedStructureActionIndex(): Map<number, Map<number, HexEntityInfo>> {
    const index = new Map<number, Map<number, HexEntityInfo>>();
    this.worldSpatialProjection.getStructures(activeMapLayer()).forEach((structure) => {
      if (!isStandingStructure(structure)) return;

      const normalized = Position.fromContract({
        x: structure.hexCoords.col,
        y: structure.hexCoords.row,
      }).getNormalized();
      const row = index.get(normalized.x) ?? new Map<number, HexEntityInfo>();
      row.set(normalized.y, {
        id: structure.entityId,
        owner: this.getStructureOwnerAddress(structure.entityId),
      });
      index.set(normalized.x, row);
    });
    return index;
  }

  private clearMovementActionOptionsForSelectedArmy(entityId: ID): void {
    const { selectedEntityId } = getLiveWorldmapEntityActions();
    if (selectedEntityId !== entityId) {
      return;
    }

    this.updateEntityActionPaths(new Map());
    this.highlightHexManager.highlightHexes([]);
    this.state.updateEntityActionHoveredHex(null);
    this.applyContextualHoverPalette(this.previouslyHoveredHex ?? null);
  }

  private queueArmySelectionRecovery(selectedEntityId: ID, playerAddress: ContractAddress): void {
    if (this.armySelectionRecoveryInFlight.has(selectedEntityId)) {
      return;
    }

    this.armySelectionRecoveryInFlight.add(selectedEntityId);

    void (async () => {
      try {
        await runWorldmapArmySelectionRecovery({
          awaitActiveChunkSwitch: this.globalChunkSwitchPromise
            ? async () => {
                await this.globalChunkSwitchPromise;
              }
            : undefined,
          forceChunkRefresh: async () => {
            await this.updateVisibleChunks(true, {
              reason: "default",
              triggerReason: "army_selection_recovery",
            });
          },
          isArmyAvailable: () => this.armyManager.hasArmy(selectedEntityId),
          onRecovered: () => {
            this.onArmySelection(selectedEntityId, playerAddress, { deferDuringChunkTransition: false });
          },
          onUnavailable: () => {
            if (import.meta.env.DEV) {
              console.warn(
                `[Worldmap] Army ${selectedEntityId} still unavailable after forced chunk refresh during selection recovery`,
              );
            }
          },
          onError: (error) => {
            if (import.meta.env.DEV) {
              console.warn(`[Worldmap] Army selection recovery failed for ${selectedEntityId}`, error);
            }
          },
          wait: (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)),
        });
      } catch (error) {
        console.error("[WorldMap] Unexpected army selection recovery wrapper failure", error);
      } finally {
        this.armySelectionRecoveryInFlight.delete(selectedEntityId);
      }
    })();
  }

  private onSiteUse(actionPath: ActionPath[], selectedEntityId: ID) {
    const account = useAccountStore.getState().account;
    const site = this.usableSiteAt(sceneHexOf(actionPath[actionPath.length - 1].hex));
    if (!account || !site) return;
    void sendSiteUse({
      systemCalls: this.game.systemCalls,
      signer: account,
      explorerId: safeInteger(selectedEntityId),
      troop: this.selectedArmyRow()?.troops.category,
      site,
    });
  }

  private usableSiteAt(hexCoords: HexPosition) {
    const contract = Position.fromNormalized({ x: hexCoords.col, y: hexCoords.row }).getContract();
    return usableSiteAt(this.game.store, { col: contract.x, row: contract.y, alt: activeMapLayer() });
  }

  private hasSiteCardAt(hexCoords: HexPosition): boolean {
    if (this.usableSiteAt(hexCoords) !== null) return true;
    const { col, row } = contractHexOf(hexCoords);
    const occupier = getTileAt(this.game.store, activeMapLayer(), col, row)?.occupier_type;
    return occupier === TileOccupier.DeepSite || occupier === TileOccupier.SupplyPost;
  }

  private hasBeatenSiteAt(hexCoords: HexPosition): boolean {
    const { col, row } = contractHexOf(hexCoords);
    return this.worldSpatialProjection
      .getStructuresAtHex({ alt: activeMapLayer(), col, row })
      .some((site) => site.clearedSite);
  }

  private showSelectedHexRing(selectedHex: HexPosition | null): void {
    if (!selectedHex) {
      this.selectedHexManager.resetPosition();
      return;
    }
    const position = this.offeredAttack()?.from ?? getWorldPositionForHex(sceneHexOf(selectedHex));
    this.selectedHexManager.setPosition(position.x, position.z);
  }

  private clearSelection() {
    this.clearEntitySelection();
    this.state.selectOnMap(null);
  }

  /** The selected tile as the map shows it: its ring and its plate. */
  private showSelectedTile(selectedHex: HexPosition | null): void {
    this.state.selectedHex = selectedHex;
    this.showSelectedHexRing(selectedHex);
    this.refreshSelectedPlate();
  }

  /**
   * The selection's orders, and why each tile the rules looked at offers none (ActionPaths.getRefusals): the two always
   * change together, so the map never names a reason from another moment's orders.
   */
  private updateEntityActionPaths(
    actionPaths: Map<string, ActionPath[]>,
    refusals: Map<string, OrderRefusal> = new Map(),
  ) {
    this.orderRefusals = refusals;
    // Stamp token before publishing store updates to avoid transient null-token
    // windows inside synchronous subscribers.
    this.actionPathsTransitionToken = actionPaths.size > 0 ? this.chunkTransitionToken : null;
    if (!ActionPaths.samePaths(getLiveWorldmapEntityActions().actionPaths, actionPaths)) {
      this.isApplyingLocalActionPathUpdate = true;
      try {
        this.state.updateEntityActionActionPaths(actionPaths);
      } finally {
        this.isApplyingLocalActionPathUpdate = false;
      }
    }
    // The same paths can come with other reasons: the line under the pointer and the preview read both again.
    this.sayOrdersAgain();
  }

  private syncEntityActionPathsTransitionToken(): void {
    const { selectedEntityId, actionPaths } = getLiveWorldmapEntityActions();
    this.actionPathsTransitionToken = resolveEntityActionPathsTransitionTokenSync({
      selectedEntityId,
      actionPathCount: actionPaths.size,
      previousTransitionToken: this.actionPathsTransitionToken,
    });
  }

  private isMissingActionPathOwnershipState(): boolean {
    const { selectedEntityId, actionPaths } = getLiveWorldmapEntityActions();
    return shouldClearEntitySelectionForMissingActionPathOwnership({
      selectedEntityId,
      actionPathCount: actionPaths.size,
      actionPathsTransitionToken: this.actionPathsTransitionToken,
      allowPendingLocalOwnership: this.isApplyingLocalActionPathUpdate,
    });
  }

  private clearEntitySelection() {
    this.highlightHexManager.highlightHexes([]);
    this.updateEntityActionPaths(new Map());
    this.state.deselectEntity();
    this.pointerOrderTip.refresh();
    this.applyContextualHoverPalette(this.previouslyHoveredHex ?? null);
    this.attachWorldmapManagerLabels();
  }

  private applyContextualHoverPalette(hexCoords: HexPosition | null): void {
    this.interactiveHexManager.applyHoverPalette(this.resolveContextualHoverPalette(hexCoords));
  }

  private resolveContextualHoverPalette(hexCoords: HexPosition | null) {
    const { selectedEntityId } = getLiveWorldmapEntityActions();
    const hasSelection = selectedEntityId !== null && selectedEntityId !== undefined;
    const actionType = this.getHoveredActionType(hexCoords);

    return resolveHoverVisualPalette({
      hasSelection,
      actionType,
    });
  }

  private getHoveredActionType(hexCoords: HexPosition | null): ActionType | undefined {
    if (!hexCoords) {
      return undefined;
    }

    const hoveredHexKey = `${hexCoords.col + FELT_CENTER()},${hexCoords.row + FELT_CENTER()}`;
    const actionPath = getLiveWorldmapEntityActions().actionPaths.get(hoveredHexKey);
    return actionPath ? ActionPaths.getActionType(actionPath) : undefined;
  }

  private getStructureHexPosition(structureId: ID): HexPosition | undefined {
    const structure = this.worldSpatialProjection.getStructure(structureId);
    if (!structure) return undefined;
    const normalized = Position.fromContract({
      x: structure.hexCoords.col,
      y: structure.hexCoords.row,
    }).getNormalized();
    return { col: normalized.x, row: normalized.y };
  }

  private refreshTerrainPropOccupancy(): void {
    this.proceduralTerrain.refreshPropOccupancy((col, row) => {
      const contract = Position.fromNormalized({ x: col, y: row }).getContract();
      const hex = { col: contract.x, row: contract.y, alt: activeMapLayer() };
      return (
        hasTileOccupier(this.worldSpatialProjection.getTileAtHex(hex)?.occupierType) ||
        this.worldSpatialProjection.getArmiesAtHex(hex).length > 0 ||
        this.worldSpatialProjection.getStructuresAtHex(hex).length > 0
      );
    });
  }

  private terrainClimate(shown: { col: number; row: number } | undefined): LayerClimate {
    const base = configManager.getBiomeClimateConfig() ?? NEUTRAL_BIOME_CLIMATE;
    if (!shown || activeMapLayer()) return base;
    const center = FELT_CENTER();
    const hex = { col: shown.col + center, row: shown.row + center };
    const rules = this.expeditionGrid();
    if (rules) {
      const depth = expeditionDepth(rules, { y: hex.row });
      if (depth > 0)
        return {
          ...base,
          layerCentre: expeditionCenter(rules, hex),
          deepBoard: depth === DEEP_DEPTH ? deepBoardView.read(this.game.store, null) : null,
        };
    }
    return surfaceClimateAt(this.game.store, configManager.getActiveGameId(), hex) ?? base;
  }

  private landUnderMist(col: number, row: number): BiomeType | null {
    if (!this.landShown || activeMapLayer()) return null;
    const key = hexCellKey(col, row);
    const known = this.underMist.get(key);
    if (known !== undefined) return known;
    const center = FELT_CENTER();
    const land = expeditionLandAt(this.game.store, configManager.getActiveGameId(), {
      alt: false,
      col: col + center,
      row: row + center,
    });
    this.underMist.set(key, land);
    return land;
  }

  /**
   * A cell's facts as the terrain presents them, from one tile read and, off a spire, one structures read: its projected
   * biome, its surface (ethereal on a spire and in the Ethereal layer, etherealSurfaceAt) and whether terrain levels a pad
   * under it (a structure or a spire). Every terrain path reads a cell through here; a panned page reads thousands, and
   * each projection lookup builds a key.
   */
  private readTerrainCell(col: number, row: number): TerrainCellFacts {
    const center = FELT_CENTER();
    const hex = { alt: activeMapLayer(), col: col + center, row: row + center };
    const tile = this.worldSpatialProjection.getTileAtHex(hex);
    const spire = tile?.occupierType === TileOccupier.Spire;
    const structures = this.worldSpatialProjection.getStructuresAtHex(hex);
    const deepZone = this.deepZoneOf(hex);
    return {
      projectedBiome: tile ? requireBiomeTypeFromId(tile.biome) : undefined,
      surfacePresentation: deepZone ? "deep" : etherealSurfaceAt(this.expeditionGrid(), hex, tile),
      deepZone,
      occupied: spire || structures.length > 0,
    };
  }

  private currentCameraLayer: MapLayer = 0;

  protected override atmosphereEnvironment(): AtmosphereEnvironment {
    return LAYER_PLACES[this.currentCameraLayer] ?? "world";
  }

  syncWeatherPlace(): WeatherPlace | undefined {
    const rules = this.expeditionGrid();
    const gameId = configManager.getActiveGameId();
    const hex = { ...contractHexOf(this.getCameraTargetHex()), alt: activeMapLayer() };
    this.currentCameraLayer = cameraLayer(rules, this.game.store, gameId, hex);
    const place = LAYER_PLACES[this.currentCameraLayer];
    this.proceduralTerrain.setLayerMist(place);
    if (place) MIST_FOCUS.value.copy(this.controls.target);
    if (hex.alt) return;
    if (!rules) return surfaceWeather(undefined, gameId, { x: 0, z: 0 });
    const { col, row } = expeditionCenter(rules, hex);
    const center = FELT_CENTER();
    const at = worldHexToWorld(col - center, row - center);
    if (place === "deep") {
      const currentDay = dayOf(rules, getBlockTimestamp().currentBlockTimestamp);
      if (!currentDay) return;
      return { event: place, day: currentDay.index, col, row, ...at };
    }
    if (place) return { event: place, day: mapDayIndexOf(rules, row), col, row, ...at };
    const day = surfaceClimateAt(this.game.store, gameId, hex)?.day;
    if (!day) return;
    return surfaceWeather(day, gameId, at);
  }

  private deepZoneOf(hex: { col: number; row: number; alt: boolean }): DeepZone | undefined {
    if (hex.alt) return undefined;
    const revision = this.game.store.getRevision();
    if (this.deepZones?.revision !== revision) this.deepZones = { revision, at: this.readDeepZones() };
    return this.deepZones.at(hex);
  }

  private deepZones: { revision: number; at: (hex: { col: number; row: number }) => DeepZone | undefined } | null =
    null;

  private readDeepZones(): (hex: { col: number; row: number }) => DeepZone | undefined {
    const rules = this.expeditionGrid();
    const deep = this.game.store.get("DeepRules", { game_id: configManager.getActiveGameId() });
    const size = deepMapSize(this.game.store, configManager.getActiveGameId());
    if (!rules || !deep || size === undefined) return () => undefined;
    return (hex) => deepZoneAt(rules.spacing, deep, size, hex) ?? undefined;
  }

  /** The game's expedition grid, read once per game: the terrain asks it of every cell it draws. */
  private expeditionGrid(): ExpeditionRules | null {
    const gameId = configManager.getActiveGameId();
    if (this.expeditionGridOf?.gameId === gameId) return this.expeditionGridOf.rules;
    const rules = readExpeditionRules(this.game.store, gameId);
    // Rules that have not arrived read as none: they are asked again until the game's slice rules are in.
    if (rules || this.game.store.get("SliceRules", { game_id: gameId })) this.expeditionGridOf = { gameId, rules };
    return rules;
  }

  protected getWarpTravelLifecycleAdapter(): WarpTravelLifecycleAdapter {
    return {
      onSetupStart: () => this.configureWarpTravelSetupStart(),
      onInitialSetupStart: () => this.prepareWarpTravelInitialSetup(),
      // The camera is shared across scenes, so re-entry inherits the previous
      // scene's zoom; realign to the player's persisted worldmap band.
      onResumeStart: () => this.alignWorldmapCameraToDistance(this.resolvePreferredWorldmapCameraDistance()),
      moveCameraToSceneLocation: () => this.moveCameraToURLLocation({ requestRefresh: false }),
      attachManagerLabels: () => this.attachWorldmapManagerLabels(),
      registerStoreSubscriptions: () => {
        this.registerStoreSubscriptions();
        // World-update (native store→scene) listeners are disposed on every switch-off but were
        // only registered in the constructor, leaving the map permanently deaf after any
        // scene switch (armies never re-appear: unlike tiles/structures they have no
        // scene-local repair path). Re-arming here also replays existing native store entities
        // (runOnInit), so re-entry re-adds anything missed while the listeners were dead.
        this.registerWorldUpdateSubscriptions();
      },
      setupCameraZoomHandler: () => this.setupCameraZoomHandler(),
      refreshScene: (setupContext) => this.refreshWarpTravelScene(setupContext),
      reportSetupError: (error, phase) => this.reportWarpTravelRefreshError(error, phase),
      disposeStoreSubscriptions: () => this.disposeStoreSubscriptions(),
      onAfterDisposeSubscriptions: () => this.disposeWorldUpdateSubscriptions(),
      detachManagerLabels: () => this.detachWorldmapManagerLabels(),
    };
  }

  private announceWorldmapSceneReady(bootToken: number, phase: WorldmapWarpTravelPhase): void {
    usePlayRouteReadinessStore.getState().markWorldmapReady(bootToken);
    if (phase === "initial") {
      this.skipNextInitialSetupUrlRefresh = true;
    }
    this.retryPendingHoverLabelRecovery("scene_ready");
  }

  private announceWorldmapConverged(bootToken: number): void {
    usePlayRouteReadinessStore.getState().markWorldmapConverged(bootToken);
    markGameEntryMilestone("worldmap-fetch-completed");
    this.reconcileHoverLabels("initial_refresh");
  }

  private prepareWarpTravelInitialSetup(): void {
    this.clearTileEntityCache();
  }

  private attachWorldmapManagerLabels(): void {
    this.reconcileHoverLabels();
  }

  private detachWorldmapManagerLabels(): void {
    this.clearPendingHoverLabelRecovery("detach");
    this.hoverLabelManager.onHexLeave();
    this.hoverMapSite(null);
    this.armyManager.removeLabelsFromScene();
    this.structureManager.removeLabelsFromScene();
  }

  private async refreshWarpTravelScene(setupContext: SceneSetupContext): Promise<void> {
    const phase: WorldmapWarpTravelPhase = this.hasInitialized ? "resume" : "initial";
    const readiness = usePlayRouteReadinessStore.getState();
    const bootToken = readiness.bootToken;
    const requiresAmbientConvergence = !readiness.worldmapConverged;

    await startWorldmapEntryReadiness({
      bootToken,
      commitCriticalPass: () => this.commitCriticalWorldmapPass(phase),
      isCurrent: () => setupContext.isCurrent() && bootToken === getCurrentPlayRouteBootToken(),
      markCriticalPassReady: (currentBootToken) => this.announceWorldmapSceneReady(currentBootToken, phase),
      markWorldmapConverged: (currentBootToken) => this.announceWorldmapConverged(currentBootToken),
      requiresAmbientConvergence,
      reportAmbientConvergenceError: (error) => this.reportAmbientConvergenceError(error),
      waitForAmbientConvergence: () => this.awaitInitialTerrainConvergence(),
    });
    if (setupContext.isCurrent()) this.showSelectedHexRing(useUIStore.getState().selectedHex);
  }

  /** A boot that starts while the map is shown gets the same entry readiness a setup would have given it. */
  private announceEntryReadinessWhileShown(): void {
    this.refreshWarpTravelScene({ isCurrent: () => !this.isSwitchedOff }).catch((error) =>
      this.reportWarpTravelRefreshError(error, "resume"),
    );
  }

  /**
   * The map's first setup waits for where it opens: a route without a hex opens on the realm the entry selects
   * (entry-destination), which can arrive after the snapshot. The world origin and every chunk follow the camera from
   * the first, so the camera stands there before anything is placed, never on the way after it.
   */
  public override async setup(setupContext?: SceneSetupContext): Promise<void> {
    setActiveTerrainBiomeMap(this.proceduralTerrain.biomeTexture);
    if (!this.hasInitialized) await this.openOnEntryDestination();
    await super.setup(setupContext);
    this.mapPlates.setVisible(true);
  }

  private async openOnEntryDestination(): Promise<void> {
    if (resolvePlayRouteWorldPosition(window.location)) return;
    const destination = await whenEntryDestinationSettled();
    if (destination) this.moveCameraToMapPosition(destination, "entry");
  }

  /** A flight holds the camera: no chunk work (terrain pages, composites, refreshes) draws on its way. */
  protected override onCameraHeld(held: boolean): void {
    this.chunkWorkQueue.setHeld(held);
    if (held) this.updateCameraTargetHexThrottled?.flush();
    else this.tellCameraView();
  }

  private reportAmbientConvergenceError(error: unknown): void {
    console.error(`[WorldMap] Ambient convergence failed: ${formatReadableErrorForConsole(error)}`);
  }

  private async commitCriticalWorldmapPass(phase: WorldmapWarpTravelPhase): Promise<void> {
    if (phase === "resume") return this.presentTerrain(phase);
    this.preparesOpeningView = true;
    try {
      const startedAt = performance.now();
      await this.presentTerrain(phase);
      recordGameEntryDuration("worldmap-first-terrain", performance.now() - startedAt);
      markGameEntryMilestone("worldmap-terrain-visible");
      tellGroundStands();
      await this.waitForEntryModels();
    } finally {
      this.preparesOpeningView = false;
    }
  }

  private preparesOpeningView = false;

  public isReadyToRender(): boolean {
    return !this.preparesOpeningView;
  }

  private async presentTerrain(phase: WorldmapWarpTravelPhase): Promise<void> {
    this.worldOriginLocked = true;
    if (
      !(await this.refreshVisibleChunksForWarpTravel(phase)) &&
      !(await this.refreshVisibleChunksForWarpTravel(phase))
    ) {
      throw new Error(`World map did not finish its ${phase} interactive refresh.`);
    }
    await this.waitForLatestTerrainPresentation();
  }

  /**
   * The doorway stays up until the models the opening view asked for are loaded and their pipelines compiled: their
   * shader builds run behind it, not in the first frames a player sees (one to three seconds of stutter on a phone
   * otherwise). The armies' character runtime is prepared with them, though no army may be in view yet: its first
   * setup otherwise lands in the first pan that brings one in.
   */
  private async waitForEntryModels(): Promise<void> {
    this.armyManager.prepareCharacterRuntime();
    const warming = this.warmBehindTheDoorway();
    if ((await whenModelPreparationSettles(ENTRY_MODELS_WAIT_MS, warming)) === "timed-out") {
      console.warn(`[Worldmap] entry models still preparing after ${ENTRY_MODELS_WAIT_MS}ms; entering anyway`);
    }
    await this.compilePipelines(this.scene, this.scene, tellProgramsReady);
    this.preparesOpeningView = false;
    await this.drawFirstTimeWithWhatPlayBringsIn();
    markGameEntryMilestone("worldmap-models-ready");
  }

  private async drawFirstTimeWithWhatPlayBringsIn(): Promise<void> {
    const centre = this.getCameraGroundIntersection();
    this.selectedHexManager.setPosition(centre.x, centre.z);
    this.armyManager.showTroopSamples(centre);
    try {
      await drawFirstTimeInSteps(this.scene, async (share) => {
        const wasDrawn = await this.drawWithShadows();
        tellFirstPicturesDrawn(share);
        return wasDrawn;
      });
    } finally {
      this.showSelectedHexRing(useUIStore.getState().selectedHex);
      this.armyManager.hideTroopSamples();
    }
  }

  private async warmBehindTheDoorway(): Promise<void> {
    if (!this.compilePipelines.blocksFrames?.()) return;
    const device = settledGraphics()?.device;
    if (device && compilesSlowlyOnAPhone(device)) await this.prepareRealmAhead();
    else await this.warmWhatPlayDrawsNext(0);
  }

  private async prepareRealmAhead(): Promise<void> {
    await this.sceneManager.getSceneByName(SceneName.Hexception)?.prepareAhead();
  }

  private async waitForLatestTerrainPresentation(): Promise<void> {
    for (;;) {
      const pending = this.terrainPresentationPromise;
      await pending;
      if (pending === this.terrainPresentationPromise) return;
    }
  }

  private async refreshVisibleChunksForWarpTravel(phase: WorldmapWarpTravelPhase): Promise<boolean> {
    if (!this.globalChunkSwitchPromise) {
      return this.updateVisibleChunks(true, { reason: "default", triggerReason: `${phase}_setup` });
    }

    await waitForChunkTransitionToSettle(
      () => this.globalChunkSwitchPromise,
      (error) => console.warn("Active world map refresh failed while resuming:", error),
      { isSwitchedOff: () => this.isSwitchedOff },
    );
    return !this.isSwitchedOff && this.currentChunk !== "null";
  }

  private async awaitInitialTerrainConvergence(): Promise<void> {
    await waitForWorldmapHydratedRefreshQueueIdle({
      isSwitchedOff: () => this.isSwitchedOff,
      setTimeoutFn: (callback, delayMs) => window.setTimeout(callback, delayMs),
      state: this.hydratedRefreshQueueState,
    });

    await this.waitForPendingChunkRefreshConvergence();
  }

  private async waitForPendingChunkRefreshConvergence(): Promise<void> {
    const requestToken = this.chunkRefreshRequestToken;
    if (!this.hasPendingChunkRefresh(requestToken)) {
      return;
    }

    await this.waitForRequestedChunkRefresh(requestToken);
  }

  private hasPendingChunkRefresh(requestToken: number): boolean {
    return (
      this.chunkRefreshAppliedToken < requestToken || this.chunkRefreshRunning || this.chunkRefreshTimeout !== null
    );
  }

  private commitCurrentChunkAuthority(chunkKey: string): void {
    const previousChunk = this.currentChunk;
    this.currentChunk = chunkKey;
    this.traceChunk("chunk_activated", {
      previousChunk,
      nextChunk: chunkKey,
    });
  }

  private unregisterVisibilityChunk(chunkKey: string): void {
    this.traceChunk("chunk_deactivated", {
      chunkKey,
    });
    this.visibilityManager?.unregisterChunk(chunkKey);
  }

  private async restorePreviousChunkVisualsAfterRollback(oldStartRow: number, oldStartCol: number): Promise<void> {
    this.updateCurrentChunkBounds(oldStartRow, oldStartCol);
    await this.updateHexagonGrid(oldStartRow, oldStartCol, this.renderChunkSize.height, this.renderChunkSize.width);
  }

  private clearSceneChunkBounds(): void {
    this.applySceneChunkBounds(undefined);
  }

  private forceVisibilityManagerUpdate(): void {
    this.visibilityManager?.forceUpdate();
  }

  private queueChunkVisibilityUnregister(chunkKey: string): void {
    this.unregisterChunkOnNextFrame(chunkKey);
  }

  private configureWarpTravelSetupStart(): void {
    this.claimInteractionOwnership();
    this.logInteractionDebug("setup_start", {
      hasInitialized: this.hasInitialized,
      hasInitialSetupPromise: this.isInitialWarpTravelSetupInFlight(),
      existingStoreSubscriptionCount: this.storeSubscriptions.length,
    });
    this.syncUrlChangedListenerLifecycle("setup");
    this.controls.maxDistance = WORLDMAP_CAMERA_ZOOM.maxDistance;
    this.lockMapControlsZoom();
    this.camera.fov = resolveWorldmapCameraFieldOfViewDegrees();
    this.camera.far = 65;
    this.camera.updateProjectionMatrix();
    this.configureWorldmapShadows();
    this.controls.enablePan = true;
    this.controls.enableZoom = false;
    this.controls.zoomToCursor = false;
    this.lastControlsCameraDistance = this.getCurrentCameraDistance();

    // Frontier's deploy order stays open as the map comes up: its tile is picked here.
    if (!this.isFrontierHud() || deployShownOnMap() === null)
      useUIStore.getState().setLeftNavigationView(LeftView.None);
  }

  private reportWarpTravelRefreshError(error: unknown, phase: "initial" | "resume"): void {
    console.error(`Failed to update visible chunks (${phase}):`, error);
  }

  private resetZoomHardeningRuntimeState(): void {
    this.chunkRefreshRuntimeState = renewWorldmapChunkRefreshRuntimeState(this.chunkRefreshRuntimeState, (timeoutId) =>
      clearTimeout(timeoutId),
    );
    this.pendingChunkRefreshForce = false;
    this.pendingChunkRefreshReasons.clear();
    this.pendingChunkRefreshUiReason = "default";
    this.terrainVisibilityHealthMonitor.reset();
    this.zoomRefreshPlannerState = createWorldmapZoomRefreshPlannerState();
    this.lastPublishedStableCameraView = this.zoomCoordinator.getSnapshot().stableBand;
    this.lastPublishedZoomStatus = "idle";
    this.lastChunkSwitchMovement = null;
    this.isShortcutArmySelectionInFlight = false;
  }

  private applyWorldmapSceneExitProjection(nextSceneName?: SceneName): void {
    if (nextSceneName !== SceneName.WorldMap) {
      this.camera.fov = CAMERA_CONFIG.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private invalidateWorldmapSwitchOffTransitions(): void {
    this.isSwitchedOff = true;
    this.darkPassage.cancel(mistAnimationTime.value);
    this.skipNextInitialSetupUrlRefresh = false;
    const switchOffTransitionState = invalidateWorldmapSwitchOffTransitionState({
      chunkTransitionToken: this.chunkTransitionToken,
      isChunkTransitioning: this.isChunkTransitioning,
      globalChunkSwitchPromise: this.globalChunkSwitchPromise,
    });
    this.chunkTransitionToken = switchOffTransitionState.chunkTransitionToken;
    this.terrainTimeoutRecoveryAuthority = null;
    this.exactTerrainPreparations.clear();
    this.isChunkTransitioning = switchOffTransitionState.isChunkTransitioning;
    this.globalChunkSwitchPromise = switchOffTransitionState.globalChunkSwitchPromise;
  }

  private clearWorldmapLoadingStateForSwitchOff(): void {
    this.syncUrlChangedListenerLifecycle("switchOff");
    this.cancelHexGridComputation?.();
    this.cancelHexGridComputation = undefined;
    if (this.chunkRecoveryTimeout !== null) {
      clearTimeout(this.chunkRecoveryTimeout);
      this.chunkRecoveryTimeout = null;
    }
  }

  private resetWorldmapInteractionForSwitchOff(nextSceneName?: SceneName): void {
    this.currentHoverLabelHex = null;
    this.clearPendingHoverLabelRecovery("switch_off");
    this.resetInteractionSelectionForSwitchOff(nextSceneName);
    this.releaseInteractionOwnership("switch_off");
    this.runWarpTravelSwitchOffLifecycle();
  }

  private clearWorldmapVisibilityRuntimeForSwitchOff(): void {
    this.detachWorldmapZoomInput();
    this.wheelHandler = null;
    this.unregisterTrackedVisibilityChunks();
    this.resetZoomHardeningRuntimeState();
  }

  onSwitchOff(nextSceneName?: SceneName) {
    this.logInteractionDebug("switch_off_invoked", {
      nextSceneName,
      existingStoreSubscriptionCount: this.storeSubscriptions.length,
      ...this.getInteractionDebugSnapshot(),
    });
    this.applyWorldmapSceneExitProjection(nextSceneName);
    this.mapPlates.setVisible(false);
    this.combatPresentationRuntime.breakOffFights();
    this.fxManager.clear();
    this.invalidateWorldmapSwitchOffTransitions();
    // A dive through a spire ends with the map: it writes the shared camera and canvas no more.
    this.spireDive?.dive.cancel();
    this.clearWorldmapLoadingStateForSwitchOff();
    this.resetWorldmapInteractionForSwitchOff(nextSceneName);
    this.clearWorldmapVisibilityRuntimeForSwitchOff();

    const runtimeState = applyWorldmapSwitchOffRuntimeState({
      pinnedChunkKeys: this.pinnedChunkKeys,
      pinnedRenderAreas: this.pinnedRenderAreas,
      hydratedChunkRefreshes: this.hydratedChunkRefreshes,
      hydratedRefreshSuppressionAreaKeys: this.hydratedRefreshSuppressionAreaKeys,
      clearStreamingWork: () => this.clearStreamingWorkState(),
      clearQueuedPrefetchState: () => this.clearQueuedPrefetchState(),
    });
    this.pendingArmyMovementVisualLifecycleDisposers.forEach((dispose) => dispose());
    this.pendingArmyMovementVisualLifecycleDisposers.clear();
    this.pendingExploreLatencyActions.clear();

    this.isSwitchedOff = runtimeState.isSwitchedOff;
    this.lastControlsCameraDistance = runtimeState.lastControlsCameraDistance;
    this.currentChunk = runtimeState.currentChunk;

    // Note: Don't clean up shortcuts here - they should persist across scene switches
    // Shortcuts will be cleaned up when the scene is actually destroyed
  }

  /**
   * An explored tile its explore is waiting to see: the explore is rendered once a terrain presentation draws the tile
   * (presentExploredTiles), not when its page was rebuilt, which the composite and the terrain's own pages follow.
   */
  private awaitExploredTilePresentation(hexCoords: HexPosition): void {
    const targetKey = `${hexCoords.col},${hexCoords.row}`;
    const revealedBy = Array.from(this.pendingExploreLatencyActions.entries()).flatMap(([entityId, action]) => {
      if (action.targetKey !== targetKey) return [];
      this.pendingExploreLatencyActions.delete(entityId);
      return [action.actionId];
    });
    if (revealedBy.length === 0) return;
    this.exploredTilesAwaitingPresentation.set(targetKey, [
      ...(this.exploredTilesAwaitingPresentation.get(targetKey) ?? []),
      ...revealedBy,
    ]);
  }

  /**
   * A terrain page presented with an awaited explored tile on it (its biome, not the unexplored outline) draws that
   * explore's ground: the page that draws the tile, not the camera's critical pages, which may be presented already.
   * The explore is rendered once that ground reads as explored, half of the fog over it swept away.
   */
  private presentExploredTiles(
    cells: readonly { biomeKey: string; col: number; row: number }[],
    pageKey: string,
    pageOrigin: { col: number; row: number },
  ): void {
    if (this.exploredTilesAwaitingPresentation.size === 0) return;
    for (const [targetKey, revealedBy] of takeShownTiles(this.exploredTilesAwaitingPresentation, cells, FELT_CENTER(), {
      key: pageKey,
      size: WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize,
      origin: pageOrigin,
    })) {
      const [col, row] = targetKey.split(",").map((value) => Number(value) - FELT_CENTER());
      this.proceduralTerrain.whenShroudRevealed(col, row, () => {
        revealedBy.forEach((actionId) => recordClientActionRendered(actionId));
        presentResult(`explore:${targetKey}`);
      });
    }
  }

  isColRowInVisibleChunk(col: number, row: number) {
    const origin = readChunkKey(this.currentChunk);
    if (!origin) return false;
    const { startRow, startCol } = origin;
    const bounds = getRenderBounds(startRow, startCol, this.renderChunkSize, this.chunkSize);
    const insideChunkBounds =
      col >= bounds.minCol && col <= bounds.maxCol && row >= bounds.minRow && row <= bounds.maxRow;

    if (!insideChunkBounds) {
      return false;
    }

    const worldPosition = getWorldPositionForHex({ col, row });
    return this.visibilityManager.isPointVisible(worldPosition);
  }

  /**
   * Structures hide the underlying biome tile. When they change within the current
   * render window we need to refresh the hex grid so tiles don't linger underneath.
   */
  private scheduleTileRefreshIfAffectsCurrentRenderBounds(
    oldHex?: { col: number; row: number } | null,
    newHex?: { col: number; row: number } | null,
  ): void {
    if (
      shouldRequestTileRefreshForStructureBoundsChange({
        currentChunk: this.currentChunk,
        isChunkTransitioning: this.isChunkTransitioning,
        oldHex,
        newHex,
        renderSize: this.renderChunkSize,
        chunkSize: this.chunkSize,
      })
    ) {
      this.requestChunkRefresh(true);
    }
  }

  private getSurroundingChunkKeys(centerRow: number, centerCol: number): string[] {
    const chunkKeys: string[] = [];

    for (let rowOffset = -this.chunkRowsAhead; rowOffset <= this.chunkRowsBehind; rowOffset++) {
      for (let colOffset = -this.chunkColsEachSide; colOffset <= this.chunkColsEachSide; colOffset++) {
        const row = centerRow + rowOffset * this.chunkSize;
        const col = centerCol + colOffset * this.chunkSize;
        chunkKeys.push(chunkKeyOf(row, col));
      }
    }

    return chunkKeys;
  }

  getChunksAround(chunkKey: string) {
    return getRenderOverlapChunkKeys({
      centerChunkKey: chunkKey,
      renderSize: this.renderChunkSize,
      chunkSize: this.chunkSize,
    });
  }

  removeCachedMatricesAroundChunk(chunkRow: number, chunkCol: number) {
    const centerChunkKey = chunkKeyOf(chunkRow, chunkCol);
    const neighbors = getRenderOverlapNeighborChunkKeys({
      centerChunkKey,
      renderSize: this.renderChunkSize,
      chunkSize: this.chunkSize,
    });

    neighbors.forEach((chunkKey) => {
      const origin = readChunkKey(chunkKey);
      if (!origin) {
        return;
      }
      const { startRow, startCol } = origin;
      this.removePreparedTerrainForChunk(startRow, startCol);
    });
  }

  private aggressivelyInvalidateChunkTerrainCaches(
    centerChunkKey: string,
    options?: { includeSurroundingChunks?: string[] },
  ): void {
    const targetChunkKeys = new Set<string>([centerChunkKey, ...this.getChunksAround(centerChunkKey)]);
    options?.includeSurroundingChunks?.forEach((chunkKey) => targetChunkKeys.add(chunkKey));

    targetChunkKeys.forEach((chunkKey) => {
      const origin = readChunkKey(chunkKey);
      if (!origin) {
        return;
      }
      const { startRow: chunkRow, startCol: chunkCol } = origin;
      this.removePreparedTerrainForChunk(chunkRow, chunkCol);
    });
  }

  /**
   * Derive a stable projection-sync area key for a chunk key.
   * Overlapping render windows share one area so local presentation work coalesces.
   */
  private getRenderAreaKeyForChunk(chunkKey: string): string {
    return getCanonicalRenderAreaKeyForChunk(
      chunkKey,
      this.chunkSize,
      WORLDMAP_CHUNK_POLICY.projectionSync.superAreaStrides,
    );
  }

  /**
   * Compute integer bounds that fully cover all render windows inside a projection-sync area.
   */
  private getRenderFetchBoundsForArea(areaKey: string): {
    minCol: number;
    maxCol: number;
    minRow: number;
    maxRow: number;
  } {
    return getCanonicalRenderFetchBoundsForArea(
      areaKey,
      this.renderChunkSize,
      this.chunkSize,
      WORLDMAP_CHUNK_POLICY.projectionSync.superAreaStrides,
    );
  }

  /**
   * Phase 1.3: bump the per-chunk terrain generation for every chunk whose render
   * window contains the mutated hex. Cached chunks store the generation they were
   * built at; on read, a chunk is rejected only when ITS generation advanced — a
   * tile change in one chunk no longer invalidates unrelated cached chunks. Uses
   * the same analytical resolution as invalidateAllChunkCachesContainingHex (here
   * unfiltered by cache state, so a chunk cached later still observes the bump).
   */
  private bumpTerrainGenerationForHex(col: number, row: number) {
    const containingChunkKeys = getChunkKeysContainingHexInRenderBoundsAnalytically({
      col,
      row,
      renderSize: this.renderChunkSize,
      chunkSize: this.chunkSize,
      hasChunkKey: () => true,
    });
    this.exploredTilesGeneration.bump(containingChunkKeys);
  }

  private invalidateAllChunkCachesContainingHex(col: number, row: number) {
    const overlappingChunkKeys = getChunkKeysContainingHexInRenderBoundsAnalytically({
      col,
      row,
      renderSize: this.renderChunkSize,
      chunkSize: this.chunkSize,
      hasChunkKey: (chunkKey) => this.preparedTerrainCache.has(chunkKey),
    });

    if (overlappingChunkKeys.length > 0) {
      overlappingChunkKeys.forEach((chunkKey) => {
        const origin = readChunkKey(chunkKey);
        if (origin) {
          const { startRow: chunkRow, startCol: chunkCol } = origin;
          this.removePreparedTerrainForChunk(chunkRow, chunkCol);
        }
      });
      return;
    }

    const { startCol: chunkCol, startRow: chunkRow } = resolveWorldmapChunkFromHexPosition({
      col,
      row,
      chunkSize: this.chunkSize,
    });

    // Fallback: invalidate the containing stride chunk when no cached overlaps are found.
    this.removePreparedTerrainForChunk(chunkRow, chunkCol);
  }

  /**
   * Compute a forward chunk key based on camera movement to prefetch ahead.
   */
  private getDirectionalPrefetchAnchor(focusPoint: Vector3): DirectionalPrefetchAnchor | null {
    const anchor = this.lastChunkSwitchPosition;
    if (!anchor) {
      return null;
    }

    const dx = focusPoint.x - anchor.x;
    const dz = focusPoint.z - anchor.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.01) {
      return null;
    }

    const primaryAxisIsX = Math.abs(dx) >= Math.abs(dz);
    const stepSign = primaryAxisIsX ? Math.sign(dx) : Math.sign(dz);
    if (stepSign === 0) {
      return null;
    }
    const movementAxis: "x" | "z" = primaryAxisIsX ? "x" : "z";
    const movementSign = stepSign > 0 ? 1 : -1;

    const strideWorldX = this.chunkSize * HEX_SIZE * Math.sqrt(3);
    const strideWorldZ = this.chunkSize * HEX_SIZE * 1.5;

    const forwardOffsetStrides = WORLDMAP_CHUNK_POLICY.prefetch.forwardDepthStrides;
    const aheadX = primaryAxisIsX ? focusPoint.x + stepSign * strideWorldX * forwardOffsetStrides : focusPoint.x;
    const aheadZ = primaryAxisIsX ? focusPoint.z : focusPoint.z + stepSign * strideWorldZ * forwardOffsetStrides;

    const forwardChunk = resolveWorldmapChunkFromWorldPosition({
      worldX: aheadX,
      worldZ: aheadZ,
      chunkSize: this.chunkSize,
    });
    return {
      forwardChunkKey: forwardChunk.chunkKey,
      movementAxis,
      movementSign,
    };
  }

  /**
   * Prefetch the chunk in front of the camera to reduce pop-in.
   */
  private prefetchDirectionalChunks(focusPoint: Vector3) {
    const prefetchPlan = resolveWarpTravelDirectionalPrefetchPlan({
      anchor: this.getDirectionalPrefetchAnchor(focusPoint),
      chunkSize: this.chunkSize,
      forwardDepthStrides: WORLDMAP_CHUNK_POLICY.prefetch.forwardDepthStrides,
      sideRadiusStrides: WORLDMAP_CHUNK_POLICY.prefetch.sideRadiusStrides,
      areaBoundaryLookaheadStrides: WORLDMAP_CHUNK_POLICY.prefetch.areaBoundaryLookaheadStrides,
      projectionSuperAreaStrides: WORLDMAP_CHUNK_POLICY.projectionSync.superAreaStrides,
      pinnedChunkKeys: this.pinnedChunkKeys,
      currentChunk: this.currentChunk,
      prefetchedAhead: this.prefetchedAhead,
      maxPrefetchedAhead: this.maxPrefetchedAhead,
      getRenderAreaKeyForChunk: (chunkKey) => this.getRenderAreaKeyForChunk(chunkKey),
    });

    const nextDirectionalPrefetchAreaKeys = new Set(prefetchPlan.desiredAreaKeys);
    const retainedAreasChanged =
      nextDirectionalPrefetchAreaKeys.size !== this.directionalPrefetchAreaKeys.size ||
      [...nextDirectionalPrefetchAreaKeys].some((areaKey) => !this.directionalPrefetchAreaKeys.has(areaKey));
    this.directionalPrefetchAreaKeys = nextDirectionalPrefetchAreaKeys;
    this.directionalPresentationChunkKeys = new Set(prefetchPlan.presentationChunkKeysToPrewarm);
    this.pruneQueuedDirectionalPrefetches();
    if (retainedAreasChanged) {
      this.pruneWorldmapSpatialCaches();
      this.rebuildPathfindingWorkerState();
    }
    this.prefetchedAhead.splice(0, this.prefetchedAhead.length, ...prefetchPlan.nextPrefetchedAhead);

    prefetchPlan.chunkKeysToEnqueue.forEach((chunkKey) => {
      // Directional prefetch is lowest priority compared to pinned neighborhood.
      this.enqueueChunkPrefetch(chunkKey, 2);
    });

    this.directionalPresentationChunkKeys.forEach((chunkKey) => {
      void this.prewarmDirectionalPresentationChunk(chunkKey);
    });
  }

  private pruneQueuedDirectionalPrefetches(): void {
    prunePrefetchQueueByAreaKey(this.prefetchQueue, this.directionalPrefetchAreaKeys);
    this.queuedPrefetchAreaKeys = new Set(this.prefetchQueue.map((item) => item.areaKey));
  }

  private clearQueuedPrefetchState(): void {
    this.prefetchQueue = [];
    this.queuedPrefetchAreaKeys.clear();
    this.directionalPrefetchAreaKeys.clear();
    this.directionalPresentationChunkKeys.clear();
    this.prefetchedAhead.length = 0;
  }

  private enqueueChunkPrefetch(chunkKey: string, priority: number): void {
    const areaKey = this.getRenderAreaKeyForChunk(chunkKey);
    const enqueueResult = enqueueWarpTravelPrefetch({
      chunkKey,
      areaKey,
      priority,
      queue: this.prefetchQueue,
      queuedAreaKeys: this.queuedPrefetchAreaKeys,
    });
    if (enqueueResult.skipped) {
      return;
    }

    this.processPrefetchQueue();
  }

  private processPrefetchQueue(): void {
    const drainResult = drainWarpTravelPrefetchQueue({
      isSwitchedOff: this.isSwitchedOff,
      queue: this.prefetchQueue,
      queuedAreaKeys: this.queuedPrefetchAreaKeys,
      activePrefetches: this.activePrefetches,
      maxConcurrentPrefetches: this.maxConcurrentPrefetches,
      desiredAreaKeys: this.directionalPrefetchAreaKeys,
      pinnedAreaKeys: this.pinnedRenderAreas,
    });

    if (drainResult.shouldClearQueuedState) {
      this.clearQueuedPrefetchState();
      return;
    }

    drainResult.startedItems.forEach((item) => {
      this.activePrefetches += 1;
      void (async () => {
        try {
          if (item.syncTiles) {
            const projectionSyncSucceeded = await this.syncProjectionTilesForChunk(item.chunkKey);
            if (projectionSyncSucceeded && this.directionalPresentationChunkKeys.has(item.chunkKey)) {
              await this.prewarmDirectionalPresentationChunk(item.chunkKey);
            }
          }
        } catch (error) {
          if (import.meta.env.DEV) {
            console.warn("[CHUNK PREFETCH] Prefetch failed for chunk", item.chunkKey, error);
          }
        } finally {
          this.activePrefetches -= 1;
          this.processPrefetchQueue();
        }
      })();
    });
  }

  private async prewarmDirectionalPresentationChunk(chunkKey: string): Promise<void> {
    if (
      !chunkKey ||
      !this.directionalPresentationChunkKeys.has(chunkKey) ||
      this.activeDirectionalPresentationPrewarms.has(chunkKey) ||
      this.preparedTerrainCache.has(chunkKey)
    ) {
      return;
    }

    const origin = readChunkKey(chunkKey);
    if (!origin) {
      return;
    }
    const { startRow, startCol } = origin;

    this.activeDirectionalPresentationPrewarms.add(chunkKey);
    try {
      const prewarmToken = this.chunkTransitionToken;
      await prewarmWorldmapChunkPresentation({
        chunkKey,
        prewarmToken,
        isLatestToken: (token) =>
          token === this.chunkTransitionToken &&
          this.directionalPresentationChunkKeys.has(chunkKey) &&
          !this.isSwitchedOff,
        isPresentationHot: (targetChunkKey) => this.preparedTerrainCache.has(targetChunkKey),
        preparePresentation: () =>
          prepareWorldmapChunkPresentation({
            chunkKey,
            startRow,
            startCol,
            renderSize: this.renderChunkSize,
            projectionSyncPromise: this.syncProjectionTilesForChunk(chunkKey),
            assetPrewarmPromise: this.prewarmChunkAssets(chunkKey),
            prepareTerrainChunk: (targetStartRow, targetStartCol, height, width) =>
              this.prepareTerrainChunk(targetStartRow, targetStartCol, height, width, "prefetch"),
            phaseTimeoutMs: WORLDMAP_CHUNK_PHASE_TIMEOUT_MS,
            onPhaseTimeout: (info) => this.handleChunkPresentationTimeout(info),
          }),
        cachePreparedTerrain: (preparedTerrain) =>
          this.cachePreparedTerrainChunk(preparedTerrain as PreparedTerrainChunk),
      });
    } finally {
      this.activeDirectionalPresentationPrewarms.delete(chunkKey);
    }
  }

  private async refreshVisualTerrainWindowFromCamera(): Promise<void> {
    if (!WORLDMAP_CHUNK_POLICY.visualPresentation.rollingWindowEnabled || this.isSwitchedOff) {
      return;
    }

    const focusPoint = this.getCameraGroundIntersection().clone();
    await this.refreshVisualTerrainWindowForFocus(focusPoint);
  }

  private invalidateVisualTerrainPageForLiveTile(col: number, row: number): Promise<void> {
    const pageKey = resolveWorldmapVisualTerrainPageKeyForHex(
      { col, row },
      WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize,
      this.getVisualTerrainPageOrigin(),
    ).pageKey;
    if (!this.visualTerrainWindowPageKeys.has(pageKey)) {
      return Promise.resolve();
    }

    // Read the whole authoritative batch when the composite runs, before ambient page rebuilds can split it.
    void this.requestVisualTerrainCompositeCommit("atomic");
    const nextRevision = this.getVisualTerrainPageRevision(pageKey) + 1;
    this.visualTerrainPageRevisions.set(pageKey, nextRevision);
    this.traceChunk("visual_page_live_tile_invalidated", { col, pageKey, revision: nextRevision, row });

    if (this.liveTilePageRebuilds.has(pageKey)) {
      return this.liveTilePageRebuilds.get(pageKey)!;
    }

    let rebuild: Promise<void>;
    rebuild = this.rebuildInvalidatedVisualTerrainPage(pageKey)
      .catch((error) => {
        console.error(`[WorldMap] Live tile page ${pageKey} failed`, error);
      })
      .finally(() => {
        if (this.liveTilePageRebuilds.get(pageKey) === rebuild) {
          this.liveTilePageRebuilds.delete(pageKey);
        }
      });
    this.liveTilePageRebuilds.set(pageKey, rebuild);
    return rebuild;
  }

  private async rebuildInvalidatedVisualTerrainPage(pageKey: string): Promise<void> {
    while (!this.isSwitchedOff && this.visualTerrainWindowPageKeys.has(pageKey)) {
      const revision = this.getVisualTerrainPageRevision(pageKey);
      const generation = this.visualTerrainGeneration;
      await waitForChunkTransitionToSettle(
        () => this.globalChunkSwitchPromise,
        (error) =>
          console.warn(`[WorldMap] Chunk transition failed before rebuilding live tile page ${pageKey}`, error),
        { isSwitchedOff: () => this.isSwitchedOff },
      );
      if (revision !== this.getVisualTerrainPageRevision(pageKey)) {
        continue;
      }

      await this.buildAndApplyVisualTerrainPage({
        generation,
        pageKey,
        preserveCoverageAuthority: true,
        priority: "visible",
        revision,
      });
      if (generation !== this.visualTerrainGeneration) {
        continue;
      }
      if (revision === this.getVisualTerrainPageRevision(pageKey)) {
        return;
      }
    }
  }

  private getVisualTerrainPageRevision(pageKey: string): number {
    return this.visualTerrainPageRevisions.get(pageKey) ?? 0;
  }

  private async refreshVisualTerrainWindowForFocus(focusPoint: Vector3): Promise<void> {
    const groundBounds = resolveWorldmapCameraGroundBounds(this.camera);
    if (!groundBounds) return;
    const nextGeneration = this.visualTerrainGeneration + 1;
    const nextWindow = resolveWorldmapVisualTerrainWindow({
      groundBounds,
      focusPoint: {
        x: focusPoint.x,
        z: focusPoint.z,
      },
      generation: nextGeneration,
      paddingHexes: WORLDMAP_CHUNK_POLICY.visualPresentation.viewportPaddingHexes,
      pageOrigin: this.getVisualTerrainPageOrigin(),
      pageSize: WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize,
    });

    if (this.visualTerrainWindow && this.visualTerrainWindowsMatch(this.visualTerrainWindow, nextWindow)) {
      this.visualTerrainWindow = { ...nextWindow, generation: this.visualTerrainGeneration };
      return;
    }

    this.visualTerrainGeneration = nextGeneration;
    this.visualTerrainWindow = nextWindow;
    this.visualTerrainWindowPageKeys = new Set(nextWindow.pageKeys);
    this.pruneVisualTerrainPageRevisions();
    this.retainVisualTerrainPagesOutsideWindow(performance.now());
    this.scheduleTerrainPresentationRetentionCleanup(WORLDMAP_CHUNK_POLICY.visualPresentation.retainedPageMs);
    this.traceChunk("visual_window_resolved", {
      activePageKeys: nextWindow.pageKeys,
      groundBounds,
      centerPageKey: nextWindow.centerPageKey,
      criticalPageKeys: nextWindow.criticalPageKeys,
      generation: nextWindow.generation,
      pageCount: nextWindow.pageKeys.length,
    });

    this.enqueueMissingVisualTerrainPages(nextWindow);
    this.rebuildTerrainPresentationComposite(nextWindow.centerPageKey);
  }

  private visualTerrainWindowsMatch(
    currentWindow: WorldmapVisualTerrainWindow,
    nextWindow: WorldmapVisualTerrainWindow,
  ): boolean {
    return (
      currentWindow.pageKeys.length === nextWindow.pageKeys.length &&
      currentWindow.pageKeys.every((pageKey) => nextWindow.pageKeys.includes(pageKey))
    );
  }

  private pruneVisualTerrainPageRevisions(): void {
    for (const pageKey of this.visualTerrainPageRevisions.keys()) {
      if (!this.visualTerrainWindowPageKeys.has(pageKey)) {
        this.visualTerrainPageRevisions.delete(pageKey);
      }
    }
  }

  private getVisualTerrainPageOrigin(): { row: number; col: number } {
    const referenceBounds = getRenderBounds(0, 0, this.renderChunkSize, this.chunkSize);
    return {
      row: referenceBounds.minRow,
      col: referenceBounds.minCol,
    };
  }

  private retainVisualTerrainPagesOutsideWindow(nowMs: number): void {
    const retainedUntilMs = nowMs + WORLDMAP_CHUNK_POLICY.visualPresentation.retainedPageMs;
    this.visualTerrainPresentationState.presentations = this.visualTerrainPresentationState.presentations.map(
      (presentation) => {
        if (presentation.coverageKind !== "visual_page") {
          return presentation;
        }

        const coverageKey = presentation.coverageKey ?? presentation.chunkKey;
        if (this.visualTerrainWindowPageKeys.has(coverageKey)) {
          return {
            ...presentation,
            retainedUntilMs: undefined,
          };
        }

        return {
          ...presentation,
          retainedUntilMs: presentation.retainedUntilMs ?? retainedUntilMs,
        };
      },
    );
  }

  private enqueueMissingVisualTerrainPages(window: WorldmapVisualTerrainWindow): void {
    window.pageKeys.forEach((pageKey) => {
      if (
        this.hasVisualTerrainCoverage(pageKey) ||
        this.activeVisualTerrainBuildPageKeys.get(pageKey)?.revision === this.getVisualTerrainPageRevision(pageKey) ||
        this.queuedVisualTerrainBuildPageKeys.get(pageKey) === window.generation
      ) {
        return;
      }

      const request: WorldmapVisualTerrainPageBuildRequest = {
        generation: window.generation,
        pageKey,
        priority: window.criticalPageKeys.includes(pageKey) ? "critical" : "visible",
        revision: this.getVisualTerrainPageRevision(pageKey),
      };
      this.queuedVisualTerrainBuildPageKeys.set(pageKey, window.generation);
      this.traceChunk("visual_page_queued", {
        generation: window.generation,
        pageKey,
      });
      void this.buildAndApplyVisualTerrainPage(request)
        .catch((error) => {
          if (this.visualTerrainWindow?.centerPageKey === pageKey) this.arrival?.failed(error);
          console.error(`[WorldMap] Visual terrain page ${pageKey} failed`, error);
        })
        .finally(() => {
          if (this.queuedVisualTerrainBuildPageKeys.get(pageKey) === window.generation) {
            this.queuedVisualTerrainBuildPageKeys.delete(pageKey);
          }
        });
    });
  }

  private async buildAndApplyVisualTerrainPage(request: WorldmapVisualTerrainPageBuildRequest): Promise<void> {
    this.activeVisualTerrainBuildPageKeys.set(request.pageKey, request);
    if (!this.shouldApplyVisualTerrainPageBuild(request)) {
      this.activeVisualTerrainBuildPageKeys.delete(request.pageKey);
      this.traceVisualTerrainPageStaleDrop(request, "stale_revision_or_window");
      return;
    }

    try {
      const preparedTerrain = await this.prepareVisualTerrainPage(request.pageKey, request.priority);
      if (!preparedTerrain || !this.shouldApplyVisualTerrainPageBuild(request)) {
        this.traceVisualTerrainPageStaleDrop(request, "stale_after_prepare");
        return;
      }

      await this.schedulePreparedTerrainCommit(request.priority, () => {
        if (!this.shouldApplyVisualTerrainPageBuild(request)) {
          this.traceVisualTerrainPageStaleDrop(request, "stale_before_commit");
          return;
        }
        this.commitVisualTerrainPageBuild(request, preparedTerrain);
      });
    } finally {
      if (this.activeVisualTerrainBuildPageKeys.get(request.pageKey) === request) {
        this.activeVisualTerrainBuildPageKeys.delete(request.pageKey);
      }
    }
  }

  private shouldApplyVisualTerrainPageBuild(request: WorldmapVisualTerrainPageBuildRequest): boolean {
    return (
      !this.isSwitchedOff &&
      this.activeVisualTerrainBuildPageKeys.get(request.pageKey) === request &&
      request.revision === this.getVisualTerrainPageRevision(request.pageKey) &&
      this.visualTerrainWindowPageKeys.has(request.pageKey) &&
      (request.transitionToken === undefined || request.transitionToken === this.chunkTransitionToken)
    );
  }

  private commitVisualTerrainPageBuild(
    request: WorldmapVisualTerrainPageBuildRequest,
    preparedTerrain: PreparedTerrainChunk,
  ): void {
    const existingPresentation = request.preserveCoverageAuthority
      ? this.getCurrentVisualTerrainPresentation(request.pageKey)
      : undefined;
    const presentation = this.createTerrainPresentationFromPreparedTerrain(preparedTerrain, {
      authoritative: existingPresentation?.cells.some((cell) => cell.authoritative) ?? false,
      authorityChunkKey: existingPresentation?.authorityChunkKey ?? null,
      coverageKey: request.pageKey,
      coverageKind: "visual_page",
      generation: this.visualTerrainGeneration,
      kind: existingPresentation?.kind ?? "provisional",
      transitionToken: request.transitionToken ?? this.chunkTransitionToken,
    });
    this.traceChunk("visual_page_built", {
      cellCount: presentation.cells.length,
      generation: request.generation,
      pageKey: request.pageKey,
      priority: request.priority,
    });
    if (this.applyVisualTerrainPagePresentation(presentation)) {
      void this.requestVisualTerrainCompositeCommit();
    }
  }

  private traceVisualTerrainPageStaleDrop(request: WorldmapVisualTerrainPageBuildRequest, reason: string): void {
    this.traceChunk("visual_page_stale_dropped", {
      currentGeneration: this.visualTerrainGeneration,
      currentRevision: this.getVisualTerrainPageRevision(request.pageKey),
      generation: request.generation,
      pageKey: request.pageKey,
      reason,
      revision: request.revision,
    });
  }

  private hasVisualTerrainCoverage(pageKey: string): boolean {
    return this.getCurrentVisualTerrainPresentation(pageKey) !== undefined;
  }

  private getCurrentVisualTerrainPresentation(pageKey: string): WorldmapTerrainPresentationEntry | undefined {
    const nowMs = performance.now();
    return this.visualTerrainPresentationState.presentations.find((presentation) => {
      if (presentation.coverageKind !== "visual_page") {
        return false;
      }
      const coverageKey = presentation.coverageKey ?? presentation.chunkKey;
      return (
        coverageKey === pageKey && (presentation.retainedUntilMs === undefined || presentation.retainedUntilMs > nowMs)
      );
    });
  }

  private getVisualTerrainTargetCoverageKeys(): Set<string> {
    return new Set(this.visualTerrainWindowPageKeys);
  }

  private async prepareVisualTerrainPage(
    pageKey: string,
    workLane: FrameBudgetWorkLane,
  ): Promise<PreparedTerrainChunk | undefined> {
    const { startRow, startCol } = parseChunkKey(pageKey);

    return this.chunkWorkQueue.schedule(
      workLane,
      () =>
        this.buildPreparedTerrainArea(
          startRow,
          startCol,
          WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize.height,
          WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize.width,
        ),
      `terrain:${workLane}-page-build`,
    );
  }

  private buildPreparedTerrainArea(
    startRow: number,
    startCol: number,
    rows: number,
    cols: number,
  ): PreparedTerrainChunk {
    const totalHexes = rows * cols;
    const { row: centerRow, col: centerCol } = this.getChunkCenter(startRow, startCol);
    const snapshot = snapshotExploredTilesRegion(this.exploredTiles, {
      centerCol,
      centerRow,
      halfCols: cols / 2,
      halfRows: rows / 2,
    });
    const terrainCells: WorldmapTerrainSourceCellRef[] = [];
    const fingerprintEntries: WorldmapTerrainSourceCellRef[] = [];
    const instanceCounts = new Map<string, number>();
    let expectedExploredTerrainInstances = 0;

    for (let index = 0; index < totalHexes; index += 1) {
      const rowOffset = Math.floor(index / cols) - rows / 2;
      const colOffset = (index % cols) - cols / 2;
      const row = centerRow + rowOffset;
      const col = centerCol + colOffset;
      const biome = (lookupSnapshotBiome(snapshot, col, row) as BiomeType | undefined) || this.landUnderMist(col, row);
      const biomeKey = biome ?? "Outline";
      const instanceIndex = instanceCounts.get(biomeKey) ?? 0;
      const { occupied, surfacePresentation } = this.readTerrainCell(col, row);
      instanceCounts.set(biomeKey, instanceIndex + 1);
      const cell = { biomeKey, col, instanceIndex, occupied, row, surfacePresentation };
      terrainCells.push(cell);

      if (biome) {
        expectedExploredTerrainInstances += 1;
        fingerprintEntries.push(cell);
      }
    }

    return {
      bounds: this.computeChunkBounds(startRow, startCol),
      chunkKey: String(startRow) + "," + String(startCol),
      expectedExploredTerrainInstances,
      startCol,
      startRow,
      terrainCells,
      terrainFingerprint: createWorldmapTerrainFingerprint(fingerprintEntries),
    };
  }

  private schedulePreparedTerrainCommit<TResult>(
    workLane: FrameBudgetWorkLane,
    commit: () => TResult,
  ): Promise<TResult | undefined> {
    return this.chunkWorkQueue.schedule(workLane, commit, `terrain:${workLane}-commit`);
  }

  private ensureCurrentExactTerrainPresentation(transitionToken: number): void {
    if (
      this.currentChunk === "null" ||
      this.visualTerrainPresentationState.presentations.some((presentation) =>
        presentation.cells.some((cell) => cell.authoritative),
      )
    ) {
      return;
    }

    const origin = readChunkKey(this.currentChunk);
    if (!origin) {
      return;
    }
    const { startRow: currentStartRow, startCol: currentStartCol } = origin;

    const preparedTerrain = this.createPreparedTerrainChunkFromCache(currentStartRow, currentStartCol);
    if (!preparedTerrain) {
      return;
    }

    this.applyTerrainPresentation(
      this.createTerrainPresentationFromPreparedTerrain(preparedTerrain, {
        authoritative: true,
        kind: "exact",
        transitionToken,
      }),
      {
        targetChunkKey: this.currentChunk,
      },
    );
  }

  private startChunkSwitchTerrainShell(input: WorldmapChunkSwitchTerrainShellInput): void {
    if (!WORLDMAP_CHUNK_POLICY.visualPresentation.provisionalShellEnabled) {
      return;
    }

    this.ensureCurrentExactTerrainPresentation(input.transitionToken);
    this.traceChunk("terrain_shell_started", {
      chunkKey: input.chunkKey,
      transitionToken: input.transitionToken,
    });

    void this.commitChunkSwitchTerrainShell(input);
  }

  private async commitChunkSwitchTerrainShell(input: WorldmapChunkSwitchTerrainShellInput): Promise<void> {
    try {
      await this.prepareAndApplyChunkSwitchTerrainShell(input);
    } catch (error) {
      console.warn("[WorldMap] Failed to build chunk switch terrain shell:", error);
    }
  }

  private async prepareAndApplyChunkSwitchTerrainShell(input: WorldmapChunkSwitchTerrainShellInput): Promise<void> {
    const exactJoin = await this.exactTerrainPreparations.waitForExact({
      chunkKey: input.chunkKey,
      transitionToken: input.transitionToken,
      timeoutMs: WORLDMAP_EXACT_TERRAIN_JOIN_BUDGET_MS,
      isExactReady: (result) => result.projectionSyncSucceeded && result.preparedTerrain !== null,
    });
    if (exactJoin.status === "exact_ready" || !this.isCurrentChunkSwitchTerrainShell(input)) {
      return;
    }

    const cachedTerrain = this.createPreparedTerrainChunkFromCache(input.startRow, input.startCol);
    const preparedTerrain =
      cachedTerrain ??
      (await this.prepareTerrainChunk(
        input.startRow,
        input.startCol,
        this.renderChunkSize.height,
        this.renderChunkSize.width,
      ));
    if (!preparedTerrain) return;
    const kind: WorldmapTerrainPresentationKind = cachedTerrain ? "exact" : "provisional";
    await this.schedulePreparedTerrainCommit("critical", () =>
      this.applyChunkSwitchTerrainShell(input, preparedTerrain, kind),
    );
  }

  private isCurrentChunkSwitchTerrainShell(input: WorldmapChunkSwitchTerrainShellInput): boolean {
    return !this.isSwitchedOff && input.transitionToken === this.chunkTransitionToken;
  }

  private applyChunkSwitchTerrainShell(
    input: WorldmapChunkSwitchTerrainShellInput,
    preparedTerrain: PreparedTerrainChunk,
    kind: WorldmapTerrainPresentationKind,
  ): void {
    const presentations = this.partitionPreparedTerrainIntoVisualPagesForPresentation(preparedTerrain, {
      authoritative: false,
      authorityChunkKey: kind === "exact" ? input.chunkKey : null,
      generation: this.visualTerrainGeneration,
      kind,
      transitionToken: input.transitionToken,
    });

    if (
      this.visualTerrainPresentationState.presentations.some(
        (existingPresentation) =>
          existingPresentation.authorityChunkKey === input.chunkKey &&
          existingPresentation.cells.some((cell) => cell.authoritative),
      )
    ) {
      this.traceChunk("terrain_shell_stale_dropped", {
        chunkKey: input.chunkKey,
        reason: "authoritative_exact_already_committed",
        transitionToken: input.transitionToken,
      });
      return;
    }

    const appliedPresentations = presentations.filter((presentation) =>
      this.applyVisualTerrainPagePresentation(presentation, {
        allowOutsideWindow: true,
        latestTransitionToken: this.chunkTransitionToken,
      }),
    );
    const committedCellCount = appliedPresentations.reduce(
      (count, presentation) => count + presentation.cells.length,
      0,
    );
    if (committedCellCount === 0) {
      return;
    }
    void this.requestVisualTerrainCompositeCommit();

    this.traceChunk("terrain_shell_committed", {
      cellCount: committedCellCount,
      chunkKey: input.chunkKey,
      kind,
      transitionToken: input.transitionToken,
    });
  }

  /** Mutates the presentation state only; the composite is committed once per batch via requestVisualTerrainCompositeCommit. */
  private applyVisualTerrainPagePresentation(
    presentation: WorldmapTerrainPresentationEntry,
    options: { allowOutsideWindow?: boolean; latestTransitionToken?: number } = {},
  ): boolean {
    const previousPresentations = [...this.visualTerrainPresentationState.presentations];
    const coverageKey = presentation.coverageKey ?? presentation.chunkKey;
    const targetCoverageKeys = this.getVisualTerrainTargetCoverageKeys();
    if (options.allowOutsideWindow || targetCoverageKeys.size === 0) {
      targetCoverageKeys.add(coverageKey);
    }
    const replacedProvisional = previousPresentations.some(
      (existingPresentation) =>
        existingPresentation.coverageKind === "visual_page" &&
        (existingPresentation.coverageKey ?? existingPresentation.chunkKey) === coverageKey &&
        existingPresentation.kind === "provisional" &&
        presentation.kind === "exact",
    );
    const status = applyWorldmapVisualTerrainPage(this.visualTerrainPresentationState, {
      authoritativeChunkKey: this.currentChunk === "null" ? null : this.currentChunk,
      latestGeneration: presentation.generation ?? this.visualTerrainGeneration,
      latestTransitionToken: options.latestTransitionToken,
      maxCompositePages: WORLDMAP_CHUNK_POLICY.visualPresentation.maxCompositePages,
      nowMs: performance.now(),
      presentation,
      targetCoverageKeys,
    });

    if (status === "stale_dropped") {
      this.traceChunk("visual_page_stale_dropped", {
        coverageKey,
        currentGeneration: this.visualTerrainGeneration,
        generation: presentation.generation,
        kind: presentation.kind,
      });
      return false;
    }

    this.recordDroppedTerrainPresentations(previousPresentations, this.visualTerrainPresentationState.presentations);
    this.traceChunk("visual_page_committed", {
      cellCount: presentation.cells.length,
      coverageKey,
      generation: presentation.generation,
      kind: presentation.kind,
    });

    if (replacedProvisional) {
      this.traceChunk("visual_page_replaced", {
        coverageKey,
        generation: presentation.generation,
      });
    }

    return true;
  }

  private clearStreamingWorkState(): void {
    this.directionalPresentationChunkKeys.clear();
    this.activeDirectionalPresentationPrewarms.clear();
  }

  private unregisterTrackedVisibilityChunks(): void {
    const trackedChunkKeys = new Set<string>(this.pinnedChunkKeys);
    if (this.currentChunk !== "null") {
      trackedChunkKeys.add(this.currentChunk);
    }

    trackedChunkKeys.forEach((chunkKey) => {
      this.visibilityManager?.unregisterChunk(chunkKey);
    });
  }

  clearCache() {
    this.unregisterTrackedVisibilityChunks();
    this.clearVisualTerrainPresentations();
    this.preparedTerrainCache.clear();
    this.preparedTerrainCacheOrder = [];
    this.exploredTiles.clear();
    this.exploredTilesGeneration.clear();
    gameWorkerManager.resetWorldState();
    this.pinnedChunkKeys.clear();
  }

  private scheduleHydratedChunkRefresh(chunkKey: string) {
    queueWorldmapHydratedChunkRefresh({
      chunkKey,
      scheduleFlush: () => this.scheduleHydratedRefreshFlush(),
      state: this.hydratedRefreshQueueState,
    });
  }

  private scheduleHydratedRefreshFlush(): void {
    Promise.resolve().then(() => {
      const activeFlush = this.hydratedRefreshQueueState.activeFlushPromise;
      if (activeFlush) {
        void activeFlush
          .catch(() => undefined)
          .finally(() => {
            void this.flushHydratedChunkRefreshes();
          });
        return;
      }

      void this.flushHydratedChunkRefreshes();
    });
  }

  private flushHydratedChunkRefreshes(): Promise<void> {
    return trackWorldmapHydratedRefreshQueueFlush(this.hydratedRefreshQueueState, async () => {
      await flushWorldmapHydratedChunkRefreshQueue({
        awaitActiveChunkSwitch: this.globalChunkSwitchPromise
          ? async () => {
              await this.globalChunkSwitchPromise;
            }
          : undefined,
        currentChunk: this.currentChunk,
        isChunkTransitioning: this.isChunkTransitioning,
        onAfterRefresh: () => undefined,
        queueFlush: () => this.scheduleHydratedRefreshFlush(),
        refreshCurrentChunk: async () => {
          const refreshToken = this.requestChunkRefresh(true, "hydrated_chunk");
          await this.waitForRequestedChunkRefresh(refreshToken);
        },
        reportRefreshError: (currentChunk, error) => {
          console.error(`[CHUNK SYNC] Hydrated chunk refresh failed for ${currentChunk}`, error);
        },
        state: this.hydratedRefreshQueueState,
        warn: (message, error) => {
          console.warn(message, error);
        },
      });
    });
  }

  private computeInteractiveHexes(startRow: number, startCol: number, width: number, height: number) {
    const normalizedWidth = Math.max(0, Math.floor(width));
    const normalizedHeight = Math.max(0, Math.floor(height));
    const { row: chunkCenterRow, col: chunkCenterCol } = this.getChunkCenter(startRow, startCol);
    const interactiveStartRow = chunkCenterRow - Math.floor(normalizedHeight / 2);
    const interactiveStartCol = chunkCenterCol - Math.floor(normalizedWidth / 2);

    const nextInteractiveHexWindowKey = `${interactiveStartRow}:${interactiveStartCol}:${normalizedWidth}:${normalizedHeight}`;

    if (this.interactiveHexWindowKey !== nextInteractiveHexWindowKey) {
      // Keep interaction state bounded to the active rendered window.
      this.interactiveHexManager.clearHexes();
      for (let row = interactiveStartRow; row < interactiveStartRow + normalizedHeight; row++) {
        for (let col = interactiveStartCol; col < interactiveStartCol + normalizedWidth; col++) {
          this.interactiveHexManager.addHex({ col, row });
        }
      }
      this.interactiveHexWindowKey = nextInteractiveHexWindowKey;
    }

    this.interactiveHexManager.updateVisibleHexes(chunkCenterRow, chunkCenterCol, normalizedWidth, normalizedHeight);
  }

  async updateHexagonGrid(startRow: number, startCol: number, rows: number, cols: number) {
    const preparedTerrain = this.buildPreparedTerrainArea(startRow, startCol, rows, cols);
    this.applyPreparedTerrainChunk(preparedTerrain);
    this.computeInteractiveHexes(startRow, startCol, cols, rows);
  }

  private createPreparedTerrainChunkFromCache(startRow: number, startCol: number): PreparedTerrainChunk | null {
    const chunkKey = chunkKeyOf(startRow, startCol);
    const cached = this.preparedTerrainCache.get(chunkKey);
    if (!cached) {
      return null;
    }

    const cachedTerrainCells = cached.terrainCells;
    const totalCachedTerrainInstances = cachedTerrainCells.length;
    const cachedExploredTerrainInstances = cachedTerrainCells.filter((cell) => cell.biomeKey !== "Outline").length;
    if (isTerrainCacheStale(cached.generation, this.exploredTilesGeneration.current(chunkKey))) {
      this.removePreparedTerrainForChunk(startRow, startCol);
      return null;
    }
    const expectedExploredTerrainInstances = cached.expectedExploredTerrainInstances;
    const terrainFingerprint = this.getTerrainFingerprintForChunk(startRow, startCol);
    if (
      this.shouldRejectTerrainCacheSnapshot(totalCachedTerrainInstances) ||
      this.shouldRejectExploredTerrainCacheSnapshot(cachedExploredTerrainInstances, expectedExploredTerrainInstances) ||
      shouldRejectCachedTerrainFingerprintMismatch({
        cachedTerrainFingerprint: cached.terrainFingerprint,
        currentTerrainFingerprint: terrainFingerprint,
      })
    ) {
      if (
        shouldRejectCachedTerrainFingerprintMismatch({
          cachedTerrainFingerprint: cached.terrainFingerprint,
          currentTerrainFingerprint: terrainFingerprint,
        })
      ) {
      }
      this.removePreparedTerrainForChunk(startRow, startCol);
      return null;
    }

    return {
      chunkKey,
      startRow,
      startCol,
      bounds: {
        box: cached.bounds.box.clone(),
        sphere: cached.bounds.sphere.clone(),
      },
      expectedExploredTerrainInstances,
      terrainFingerprint: cached.terrainFingerprint,
      terrainCells: cached.terrainCells,
    };
  }

  private async prepareTerrainChunk(
    startRow: number,
    startCol: number,
    rows: number,
    cols: number,
    workLane: FrameBudgetWorkLane = "critical",
  ): Promise<PreparedTerrainChunk | null> {
    const cachedChunk = this.createPreparedTerrainChunkFromCache(startRow, startCol);
    if (cachedChunk) {
      return cachedChunk;
    }

    return (
      (await this.chunkWorkQueue.schedule(
        workLane,
        () => this.buildPreparedTerrainArea(startRow, startCol, rows, cols),
        `terrain:${workLane}-prepare`,
      )) ?? null
    );
  }

  private createTerrainPresentationFromPreparedTerrain(
    preparedTerrain: PreparedTerrainChunk,
    input: {
      authoritative: boolean;
      authorityChunkKey?: string | null;
      coverageKey?: string;
      coverageKind?: "chunk" | "visual_page";
      generation?: number;
      kind: WorldmapTerrainPresentationKind;
      transitionToken: number;
    },
  ): WorldmapTerrainPresentationEntry {
    return {
      chunkKey: preparedTerrain.chunkKey,
      coverageKey: input.coverageKey ?? preparedTerrain.chunkKey,
      coverageKind: input.coverageKind ?? "chunk",
      authorityChunkKey: input.authorityChunkKey ?? preparedTerrain.chunkKey,
      kind: input.kind,
      generation: input.generation,
      transitionToken: input.transitionToken,
      bounds: {
        box: preparedTerrain.bounds.box.clone(),
        sphere: preparedTerrain.bounds.sphere.clone(),
      },
      cells: preparedTerrain.terrainCells.map((cell): WorldmapTerrainCellRef => {
        return {
          ...cell,
          authoritative: input.authoritative,
        };
      }),
    };
  }

  private partitionPreparedTerrainIntoVisualPagesForPresentation(
    preparedTerrain: PreparedTerrainChunk,
    input: {
      authoritative: boolean;
      authorityChunkKey: string | null;
      generation: number;
      kind: WorldmapTerrainPresentationKind;
      transitionToken: number;
    },
  ): WorldmapTerrainPresentationEntry[] {
    const pagePresentations = partitionPreparedTerrainIntoVisualPages({
      authorityChunkKey: input.authorityChunkKey,
      bounds: {
        box: preparedTerrain.bounds.box.clone(),
        sphere: preparedTerrain.bounds.sphere.clone(),
      },
      cells: preparedTerrain.terrainCells.map((cell): WorldmapTerrainCellRef => {
        return {
          ...cell,
          authoritative: input.authoritative,
        };
      }),
      generation: input.generation,
      kind: input.kind,
      pageOrigin: this.getVisualTerrainPageOrigin(),
      pageSize: WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize,
      transitionToken: input.transitionToken,
    });

    return pagePresentations;
  }

  private getTerrainCompositeCellCapacity(): number {
    return (
      this.renderChunkSize.width * this.renderChunkSize.height +
      WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize.width *
        WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize.height *
        WORLDMAP_CHUNK_POLICY.visualPresentation.maxCompositePages
    );
  }

  private recordDroppedTerrainPresentations(
    previousPresentations: readonly WorldmapTerrainPresentationEntry[],
    nextPresentations: readonly WorldmapTerrainPresentationEntry[],
  ): void {
    const retainedCoverage = new Set(
      nextPresentations.map((presentation) => presentation.coverageKey ?? presentation.chunkKey),
    );
    for (const presentation of previousPresentations) {
      const coverageKey = presentation.coverageKey ?? presentation.chunkKey;
      if (presentation.coverageKind !== "visual_page" || retainedCoverage.has(coverageKey)) continue;
      this.traceChunk("visual_page_evicted", {
        coverageKey,
        generation: presentation.generation,
        kind: presentation.kind,
      });
    }
  }

  private applyTerrainPresentation(
    presentation: WorldmapTerrainPresentationEntry,
    input: {
      retainPreviousExactUntilMs?: number;
      targetChunkKey: string;
    },
  ): void {
    const previousPresentations = [...this.visualTerrainPresentationState.presentations];
    const status = applyWorldmapTerrainPresentation(this.visualTerrainPresentationState, {
      authoritativeChunkKey: this.currentChunk === "null" ? null : this.currentChunk,
      latestTransitionToken: this.chunkTransitionToken,
      maxCompositeChunks: WORLDMAP_CHUNK_POLICY.visualPresentation.maxCompositeChunks,
      nowMs: performance.now(),
      presentation,
      presentations: this.visualTerrainPresentationState.presentations,
      retainPreviousExactUntilMs: input.retainPreviousExactUntilMs,
      targetChunkKey: input.targetChunkKey,
    });

    if (status === "stale_dropped") {
      this.traceChunk("terrain_shell_stale_dropped", {
        chunkKey: presentation.chunkKey,
        kind: presentation.kind,
        transitionToken: presentation.transitionToken,
        currentTransitionToken: this.chunkTransitionToken,
      });
      return;
    }

    this.recordDroppedTerrainPresentations(previousPresentations, this.visualTerrainPresentationState.presentations);
    void this.requestVisualTerrainCompositeCommit();
  }

  private rebuildTerrainPresentationComposite(
    targetChunkKey: string | null = this.currentChunk,
    commitMode: TerrainCompositeCommitMode = "ambient",
  ): void {
    const previousPresentations = [...this.visualTerrainPresentationState.presentations];
    const targetCoverageKeys = this.getVisualTerrainTargetCoverageKeys();
    const maxPresentations = WORLDMAP_CHUNK_POLICY.visualPresentation.rollingWindowEnabled
      ? WORLDMAP_CHUNK_POLICY.visualPresentation.maxCompositePages
      : WORLDMAP_CHUNK_POLICY.visualPresentation.maxCompositeChunks;
    this.visualTerrainPresentationState.presentations = getPrioritizedWorldmapTerrainPresentations({
      authoritativeChunkKey: this.currentChunk === "null" ? null : this.currentChunk,
      nowMs: performance.now(),
      presentations: this.visualTerrainPresentationState.presentations,
      targetCoverageKeys,
      targetChunkKey,
    }).slice(0, maxPresentations);

    this.recordDroppedTerrainPresentations(previousPresentations, this.visualTerrainPresentationState.presentations);
    void this.requestVisualTerrainCompositeCommit(commitMode);
  }

  /** One composite per batch of page applies, committed in the frame-budget critical lane. */
  private requestVisualTerrainCompositeCommit(
    commitMode: TerrainCompositeCommitMode = "ambient",
  ): Promise<WorldmapTerrainPresentationComposite | null> {
    if (commitMode === "atomic") this.terrainContent.invalidate();
    if (this.pendingVisualTerrainCompositeCommit) {
      return this.pendingVisualTerrainCompositeCommit;
    }
    const commit = this.chunkWorkQueue
      .schedule("critical", () => this.commitVisualTerrainComposite(), "terrain:composite")
      .then((composite) => composite ?? null)
      .finally(() => {
        if (this.pendingVisualTerrainCompositeCommit === commit) this.pendingVisualTerrainCompositeCommit = null;
      });
    this.pendingVisualTerrainCompositeCommit = commit;
    return commit;
  }

  private commitVisualTerrainComposite(): WorldmapTerrainPresentationComposite | null {
    const center = this.visualTerrainWindow?.centerPageKey;
    if (this.arrival && (!center || this.arrival.painting === center || !this.hasVisualTerrainCoverage(center))) {
      this.arrival.refresh = true;
      return null;
    }

    const transitionToken = this.chunkTransitionToken;
    const composite = composeWorldmapTerrainPresentations({
      authoritativeChunkKey: this.currentChunk === "null" ? null : this.currentChunk,
      maxCells: this.getTerrainCompositeCellCapacity(),
      nowMs: performance.now(),
      presentations: this.visualTerrainPresentationState.presentations,
      targetCoverageKeys: this.getVisualTerrainTargetCoverageKeys(),
      targetChunkKey: this.currentChunk,
    });
    // Composing and presenting are separate budgeted tasks so neither alone exceeds the frame budget.
    void this.chunkWorkQueue.schedule(
      "critical",
      () => this.applyTerrainPresentationComposite(composite, transitionToken),
      "terrain:composite:present",
    );
    return composite;
  }

  private applyTerrainPresentationComposite(
    composite: WorldmapTerrainPresentationComposite,
    transitionToken: number,
  ): void {
    if (this.isSwitchedOff || transitionToken !== this.chunkTransitionToken) return;
    if (this.arrival) {
      const center = this.visualTerrainWindow?.centerPageKey;
      if (!center || !composite.cells.some((cell) => cell.coverageKey === center)) return;
      this.arrival.painting = center;
      this.arrival.refresh = false;
    }
    let onCriticalPagesReady!: () => void;
    const criticalReady = new Promise<void>((resolve) => {
      onCriticalPagesReady = resolve;
    });
    const content = this.captureTerrainPresentationContent(composite.cells);
    const pageOrigin = this.getVisualTerrainPageOrigin();
    const { settlementAnchors } = this.collectVisibleTerrainEcologyAnchors(content.cells);
    const presentation = this.proceduralTerrain
      .presentAsync(
        {
          cells: content.cells,
          surfacePresentation: activeMapLayer() ? "ethereal" : "world",
          climate: this.terrainClimate(content.cells[0]),
          commitMode: content.commitMode,
          mapCenter: configManager.getMapCenter(),
          pageHeight: WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize.height,
          pageOrigin,
          pageWidth: WORLDMAP_CHUNK_POLICY.visualPresentation.visualPageSize.width,
          visiblePageKeys: this.visualTerrainWindow?.pageKeys,
          criticalPageKeys: this.visualTerrainWindow?.criticalPageKeys,
          onCriticalPagesReady,
          priorityPageKeys: this.visualTerrainWindow
            ? [this.visualTerrainWindow.centerPageKey, ...this.visualTerrainWindow.pageKeys]
            : undefined,
          // Structure paths are disabled until their art direction is revised.
          settlementAnchors,
          subdivisions: 2,
        },
        this.chunkWorkQueue,
        (event) => {
          this.handleTerrainPresentationEvent(event);
          if (event.kind === "page_complete") this.presentExploredTiles(content.cells, event.pageKey, pageOrigin);
        },
      )
      .then((terrainDiagnostics) => {
        if (!terrainDiagnostics) return;
        this.terrainContent.presented(content);
        publishMapSelection({ etherealTerrain: this.proceduralTerrain.getEtherealPresentation() });
        this.traceChunk("terrain_composite_rebuilt", {
          capped: composite.capped,
          cellCount: composite.cells.length,
          droppedCellCount: composite.droppedCellCount,
          proceduralBuiltPages: terrainDiagnostics.builtPages,
          proceduralPreparedCachePages: terrainDiagnostics.preparedCachePages,
          proceduralReusedPages: terrainDiagnostics.reusedPages,
          proceduralRoadSegments: terrainDiagnostics.roadSegments,
          proceduralTriangles: terrainDiagnostics.triangles + terrainDiagnostics.propTriangles,
          proceduralVertices: terrainDiagnostics.vertices,
          presentationChunkKeys: composite.presentationChunkKeys,
        });
        markShadowCastersChanged();
      })
      .catch((error) => {
        this.arrival?.failed(error);
        if (!this.isSwitchedOff) console.error("[WorldMap] Procedural terrain presentation failed", error);
        throw error;
      });
    this.terrainPresentationPromise = Promise.race([criticalReady, presentation]);
  }

  private captureTerrainPresentationContent(cells: readonly { biomeKey: string; col: number; row: number }[]) {
    return this.terrainContent.capture({
      cells,
      readCell: (col, row) => this.readTerrainCell(col, row),
      landUnderMist: (col, row) => this.landUnderMist(col, row),
    });
  }

  private handleTerrainPresentationEvent(event: TerrainPresentationEvent): void {
    this.traceTerrainPresentationEvent(event);
  }

  private traceTerrainPresentationEvent(event: TerrainPresentationEvent): void {
    switch (event.kind) {
      case "requested":
        return;
      case "source_ready":
        this.traceChunk("terrain_source_ready", {
          pageCount: event.requestedPages.length,
          revision: event.revision,
        });
        return;
      case "page_complete":
        this.traceChunk("terrain_page_complete", {
          commitCpuMs: event.commitCpuMs,
          completedPageCount: event.completedPageKeys.length,
          fingerprint: event.fingerprint,
          pageKey: event.pageKey,
          queueWaitMs: event.work.queueWaitMs,
          requiredPageCount: event.requiredPageKeys.length,
          revision: event.revision,
          workerBuildMs: event.work.workerBuildMs,
          workSource: event.work.source,
        });
        return;
      case "window_complete":
        this.traceChunk("terrain_window_converged", {
          builtPages: event.work.builtPages,
          completedPageCount: event.completedPageKeys.length,
          queueWaitMs: event.work.queueWaitMs,
          requiredPageCount: event.requiredPageKeys.length,
          reusedPages: event.work.reusedPages,
          revision: event.revision,
          sharedInFlightPages: event.work.sharedInFlightPages,
          workerBuildMs: event.work.workerBuildMs,
        });
    }
  }

  private collectVisibleTerrainEcologyAnchors(cells: readonly { biomeKey: string; col: number; row: number }[]): {
    roadAnchors: TerrainRoadAnchor[];
    settlementAnchors: TerrainSettlementAnchor[];
  } {
    return collectWorldmapTerrainEcologyAnchors({
      cells,
      getStructureFacts: (entityId) => this.structureFactsOf(entityId),
      normalizeStructureHex: (hex) => {
        const normalized = Position.fromContract({ x: hex.col, y: hex.row }).getNormalized();
        return { col: normalized.x, row: normalized.y };
      },
      projection: this.worldSpatialProjection,
      toProjectionBounds: (bounds) => this.toContractBounds(bounds),
    });
  }

  private structureFactsOf(entityId: ID) {
    const component = this.game.store.get("Structure", {
      game_id: configManager.getActiveGameId(),
      entity_id: entityId,
    });
    return component
      ? {
          base: {
            category: component.base.category as StructureType,
            level: component.base.level,
          },
          entity_id: component.entity_id,
          mineKind: presentedMineKind(component),
          owner: ContractAddress(component.owner),
        }
      : undefined;
  }

  private scheduleTerrainEcologyRefresh(): void {
    if (this.visualTerrainPresentationState.presentations.length === 0) return;
    this.rebuildTerrainPresentationComposite(this.currentChunk, "atomic");
  }

  private scheduleTerrainPresentationRetentionCleanup(
    delayMs = WORLDMAP_CHUNK_POLICY.visualPresentation.previousExactRetainMs,
  ): void {
    if (this.visualTerrainRetentionTimeout !== null) {
      window.clearTimeout(this.visualTerrainRetentionTimeout);
    }

    this.visualTerrainRetentionTimeout = window.setTimeout(() => {
      this.visualTerrainRetentionTimeout = null;
      this.rebuildTerrainPresentationComposite(this.currentChunk);
    }, delayMs);
  }

  private clearVisualTerrainPresentations(): void {
    if (this.visualTerrainRetentionTimeout !== null) {
      window.clearTimeout(this.visualTerrainRetentionTimeout);
      this.visualTerrainRetentionTimeout = null;
    }
    this.queuedVisualTerrainBuildPageKeys.clear();
    this.activeVisualTerrainBuildPageKeys.clear();
    this.terrainContent.clear();
    this.visualTerrainPageRevisions.clear();
    this.liveTilePageRebuilds.clear();
    this.visualTerrainWindow = null;
    this.visualTerrainWindowPageKeys.clear();
    this.visualTerrainPresentationState.presentations = [];
    if (this.arrival) this.arrival.painting = undefined;
    this.proceduralTerrain.clear();
  }

  private cachePreparedTerrainChunk(preparedTerrain: PreparedTerrainChunk): void {
    const chunkKey = preparedTerrain.chunkKey;

    this.preparedTerrainCache.set(chunkKey, {
      ...preparedTerrain,
      bounds: { box: preparedTerrain.bounds.box.clone(), sphere: preparedTerrain.bounds.sphere.clone() },
      generation: this.exploredTilesGeneration.current(chunkKey),
    });
    this.touchPreparedTerrainCache(chunkKey);
    this.ensurePreparedTerrainCacheLimit();
  }

  private applyPreparedTerrainChunk(preparedTerrain: PreparedTerrainChunk): void {
    const replacedShell = this.visualTerrainPresentationState.presentations.some(
      (presentation) =>
        presentation.authorityChunkKey === preparedTerrain.chunkKey && presentation.kind === "provisional",
    );
    const exactPresentations = this.partitionPreparedTerrainIntoVisualPagesForPresentation(preparedTerrain, {
      authoritative: true,
      authorityChunkKey: preparedTerrain.chunkKey,
      generation: this.visualTerrainGeneration,
      kind: "exact",
      transitionToken: this.chunkTransitionToken,
    });
    this.cachePreparedTerrainChunk(preparedTerrain);
    exactPresentations.forEach((exactPresentation) => {
      this.applyVisualTerrainPagePresentation(exactPresentation, {
        allowOutsideWindow: true,
        latestTransitionToken: this.chunkTransitionToken,
      });
    });
    void this.requestVisualTerrainCompositeCommit();
    if (replacedShell) {
      this.traceChunk("terrain_shell_replaced", {
        chunkKey: preparedTerrain.chunkKey,
        transitionToken: this.chunkTransitionToken,
      });
      this.traceChunk("visual_page_replaced", {
        chunkKey: preparedTerrain.chunkKey,
        generation: this.visualTerrainGeneration,
        kind: "exact",
      });
    }
    this.scheduleTerrainPresentationRetentionCleanup();
    this.computeInteractiveHexes(
      preparedTerrain.startRow,
      preparedTerrain.startCol,
      this.renderChunkSize.width,
      this.renderChunkSize.height,
    );
  }

  private updatePinnedChunks(newChunkKeys: string[]): void {
    const nextPinned = new Set(newChunkKeys);
    const prevPinned = this.pinnedChunkKeys;
    const removedPinnedChunks: string[] = [];

    // Compute render-area coverage for the new/old pinned sets
    const nextPinnedAreas = new Set<string>();
    nextPinned.forEach((chunkKey) => nextPinnedAreas.add(this.getRenderAreaKeyForChunk(chunkKey)));
    const pinnedAreasChanged =
      nextPinnedAreas.size !== this.pinnedRenderAreas.size ||
      [...nextPinnedAreas].some((areaKey) => !this.pinnedRenderAreas.has(areaKey));
    prevPinned.forEach((chunkKey) => {
      if (!nextPinned.has(chunkKey)) {
        removedPinnedChunks.push(chunkKey);
      }
    });

    this.pinnedChunkKeys = nextPinned;
    this.pinnedRenderAreas = nextPinnedAreas;
    this.pruneQueuedDirectionalPrefetches();
    if (pinnedAreasChanged) {
      this.pruneWorldmapSpatialCaches();
      this.rebuildPathfindingWorkerState();
    }

    removedPinnedChunks.forEach((chunkKey) => {
      if (chunkKey !== this.currentChunk) {
        this.visibilityManager?.unregisterChunk(chunkKey);
      }
    });
  }

  private getRetainedRenderAreaBounds(): WorldmapLocalBounds[] {
    const retainedAreaKeys = new Set([...this.pinnedRenderAreas, ...this.directionalPrefetchAreaKeys]);
    if (this.currentChunk !== "null") {
      retainedAreaKeys.add(this.getRenderAreaKeyForChunk(this.currentChunk));
    }
    return [...retainedAreaKeys].map((areaKey) => this.getRenderFetchBoundsForArea(areaKey));
  }

  private isHexInRetainedRenderArea(
    col: number,
    row: number,
    retainedBounds: readonly WorldmapLocalBounds[] = this.getRetainedRenderAreaBounds(),
  ): boolean {
    return isHexInsideAnyBounds(col, row, retainedBounds);
  }

  private pruneWorldmapSpatialCaches(): void {
    const retainedBounds = this.getRetainedRenderAreaBounds();
    this.pruneExploredTilesOutsideBounds(retainedBounds);
    this.retainActiveTerrainGenerations();
  }

  private pruneExploredTilesOutsideBounds(retainedBounds: readonly WorldmapLocalBounds[]): void {
    for (const [col, rows] of this.exploredTiles) {
      for (const row of rows.keys()) {
        if (!this.isHexInRetainedRenderArea(col, row, retainedBounds)) {
          rows.delete(row);
        }
      }
      if (rows.size === 0) {
        this.exploredTiles.delete(col);
      }
    }
  }

  private retainActiveTerrainGenerations(): void {
    const retainedGenerationKeys = new Set([
      ...this.preparedTerrainCache.keys(),
      ...this.pinnedChunkKeys,
      ...this.directionalPresentationChunkKeys,
    ]);
    if (this.currentChunk !== "null") {
      retainedGenerationKeys.add(this.currentChunk);
    }
    this.exploredTilesGeneration.retain(retainedGenerationKeys);
  }

  private rebuildPathfindingWorkerState(): void {
    const retainedBounds = this.getRetainedRenderAreaBounds();
    gameWorkerManager.hydrateWorldState(this.buildRetainedPathfindingWorldState(retainedBounds));
  }

  private buildRetainedPathfindingWorldState(retainedBounds: readonly WorldmapLocalBounds[]): GameWorkerWorldState {
    return {
      armies: this.collectRetainedArmyPathfinding(retainedBounds),
      exploredTiles: this.collectRetainedTilePathfinding(retainedBounds),
      structures: this.collectRetainedStructurePathfinding(retainedBounds),
    };
  }

  private collectRetainedTilePathfinding(retainedBounds: readonly WorldmapLocalBounds[]): GameWorkerExploredTile[] {
    const exploredTiles: GameWorkerExploredTile[] = [];
    const retainedTileIds = new Set<string>();
    retainedBounds.forEach((bounds) => {
      this.worldSpatialProjection.getTilesInBounds(this.toContractBounds(bounds)).forEach((tile) => {
        if (retainedTileIds.has(tile.spatialId)) return;
        retainedTileIds.add(tile.spatialId);
        const normalized = Position.fromContract({ x: tile.hexCoords.col, y: tile.hexCoords.row }).getNormalized();
        exploredTiles.push({
          biome: requireBiomeTypeFromId(tile.biome),
          col: normalized.x,
          row: normalized.y,
        });
      });
    });
    return exploredTiles;
  }

  private collectRetainedStructurePathfinding(retainedBounds: readonly WorldmapLocalBounds[]): GameWorkerEntityHex[] {
    const structures: GameWorkerEntityHex[] = [];
    const retainedStructureIds = new Set<ID>();
    retainedBounds.forEach((bounds) => {
      const contractBounds = this.toContractBounds(bounds);
      this.worldSpatialProjection.getStructuresInBounds(contractBounds).forEach((structure) => {
        if (!isStandingStructure(structure) || retainedStructureIds.has(structure.entityId)) {
          return;
        }
        retainedStructureIds.add(structure.entityId);
        const normalized = Position.fromContract({
          x: structure.hexCoords.col,
          y: structure.hexCoords.row,
        }).getNormalized();
        structures.push({
          col: normalized.x,
          info: {
            id: structure.entityId,
            owner: this.getStructureOwnerAddress(structure.entityId),
          },
          row: normalized.y,
        });
      });
    });
    return structures;
  }

  private collectRetainedArmyPathfinding(retainedBounds: readonly WorldmapLocalBounds[]): GameWorkerEntityHex[] {
    const armies: GameWorkerEntityHex[] = [];
    const retainedArmyIds = new Set<ID>();
    retainedBounds.forEach((bounds) => {
      const contractBounds = this.toContractBounds(bounds);
      this.worldSpatialProjection.getArmiesInBounds(contractBounds).forEach((army) => {
        if (retainedArmyIds.has(army.entityId)) {
          return;
        }
        retainedArmyIds.add(army.entityId);
        const normalized = Position.fromContract({ x: army.hexCoords.col, y: army.hexCoords.row }).getNormalized();
        armies.push({
          col: normalized.x,
          info: {
            id: army.entityId,
            owner: this.getArmyOwnerAddress(army.entityId),
          },
          row: normalized.y,
        });
      });
    });
    return armies;
  }

  private clearStalledChunkAreaState(chunkKey: string): string | null {
    if (!chunkKey || chunkKey === "null") {
      return null;
    }

    const areaKey = this.getRenderAreaKeyForChunk(chunkKey);
    this.hydratedRefreshSuppressionAreaKeys.delete(areaKey);
    this.hydratedChunkRefreshes.delete(chunkKey);
    return areaKey;
  }

  private recoverChunkStreamingAfterStall(input: {
    reason: string;
    chunkKey: string;
    details?: Record<string, unknown>;
    refreshReason?: WorldmapForceRefreshReason;
  }): string | null {
    const areaKey = this.clearStalledChunkAreaState(input.chunkKey);
    this.scheduleChunkRecoveryWithReason(
      input.reason,
      input.chunkKey,
      {
        areaKey,
        ...input.details,
      },
      input.refreshReason ?? "default",
    );

    return areaKey;
  }

  private scheduleChunkRecovery(reason: string, chunkKey: string, details: Record<string, unknown> = {}): void {
    this.scheduleChunkRecoveryWithReason(reason, chunkKey, details, "default");
  }

  private scheduleChunkRecoveryWithReason(
    reason: string,
    chunkKey: string,
    details: Record<string, unknown> = {},
    refreshReason: WorldmapForceRefreshReason,
  ): void {
    if (this.isSwitchedOff || !chunkKey || chunkKey === "null") {
      return;
    }

    const now = Date.now();
    if (this.chunkRecoveryTimeout !== null || now - this.lastChunkRecoveryAtMs < WORLDMAP_CHUNK_RECOVERY_COOLDOWN_MS) {
      return;
    }

    const recoverySignature = this.resolveChunkRecoverySignature(reason, chunkKey, details);
    if (!this.chunkRecoveryProgress.claimRecovery(recoverySignature)) return;

    this.lastChunkRecoveryAtMs = now;
    this.traceChunk("chunk_recovery_scheduled", {
      reason,
      chunkKey,
      cooldownMs: WORLDMAP_CHUNK_RECOVERY_COOLDOWN_MS,
      ...details,
    });
    this.chunkRecoveryTimeout = window.setTimeout(() => {
      this.chunkRecoveryTimeout = null;
      this.traceChunk("chunk_recovery_executed", {
        reason,
        chunkKey,
        ...details,
      });
      this.requestChunkRefresh(true, refreshReason);
    }, 0);
  }

  private resolveChunkRecoverySignature(reason: string, chunkKey: string, details: Record<string, unknown>): string {
    const phase = typeof details.phase === "string" ? details.phase : "";
    const failingManagers = Array.isArray(details.failingManagers) ? details.failingManagers.join(",") : "";
    return `${chunkKey}|${reason}|${phase}|${failingManagers}`;
  }

  private invalidateChunkTransitionAuthorityAfterStall(staleTransitionToken: number): {
    recoveryTransitionToken: number;
    shouldInvalidateTimedOutTransition: boolean;
  } {
    const decision = resolveWorldmapChunkTransitionTimeoutRecovery({
      currentTransitionToken: this.chunkTransitionToken,
      timedOutTransitionToken: staleTransitionToken,
    });

    if (decision.shouldInvalidateTimedOutTransition) {
      this.chunkTransitionToken = decision.recoveryTransitionToken;
      this.terrainTimeoutRecoveryAuthority = {
        timedOutTransitionToken: staleTransitionToken,
        recoveryTransitionToken: decision.recoveryTransitionToken,
      };
      this.exactTerrainPreparations.releaseSuperseded(decision.recoveryTransitionToken);
    }

    return decision;
  }

  private handleChunkPresentationTimeout(info: WorldmapChunkPresentationTimeoutInfo): void {
    const areaKey = this.recoverChunkStreamingAfterStall({
      reason: "chunk_presentation_timeout",
      chunkKey: info.chunkKey,
      details: {
        phase: info.phase,
        timeoutMs: info.timeoutMs,
      },
    });
    this.traceChunk("chunk_presentation_timeout", {
      chunkKey: info.chunkKey,
      areaKey,
      phase: info.phase,
      timeoutMs: info.timeoutMs,
    });
  }

  private claimNextChunkTransitionToken(): number {
    const transitionToken = ++this.chunkTransitionToken;
    this.terrainTimeoutRecoveryAuthority = null;
    this.exactTerrainPreparations.releaseSuperseded(transitionToken);
    return transitionToken;
  }

  private addWorldUpdateSubscription(unsub: unknown) {
    if (typeof unsub === "function") {
      this.worldUpdateUnsubscribes.push(unsub as () => void);
    }
  }

  private disposeWorldUpdateSubscriptions() {
    this.worldUpdateUnsubscribes.forEach((unsub) => {
      try {
        unsub();
      } catch (error) {
        console.warn("[WorldmapScene] Failed to unsubscribe world update listener", error);
      }
    });
    this.worldUpdateUnsubscribes = [];
  }

  private async syncProjectionTilesForChunk(chunkKey: string): Promise<boolean> {
    if (this.isSwitchedOff) {
      return false;
    }

    try {
      const areaKey = this.getRenderAreaKeyForChunk(chunkKey);
      const localBounds = this.getRenderFetchBoundsForArea(areaKey);
      const tiles = this.worldSpatialProjection.getTilesInBounds(this.toContractBounds(localBounds));
      const syncedTileCount = this.syncExploredTilesFromProjection(tiles);

      this.traceChunk("projection_tiles_synced", {
        areaKey,
        localBounds,
        projectedTileCount: tiles.length,
        syncedTileCount,
      });
      return true;
    } catch (error) {
      console.error("Error syncing projected tiles:", error);
      return false;
    }
  }

  private toContractBounds(bounds: { minCol: number; maxCol: number; minRow: number; maxRow: number }) {
    const feltCenter = FELT_CENTER();
    return {
      alt: activeMapLayer(),
      minCol: bounds.minCol + feltCenter,
      maxCol: bounds.maxCol + feltCenter,
      minRow: bounds.minRow + feltCenter,
      maxRow: bounds.maxRow + feltCenter,
    };
  }

  private syncExploredTilesFromProjection(tiles: readonly TileSpatialRenderable[]): number {
    let syncedTileCount = 0;
    for (const tile of tiles) {
      const normalized = Position.fromContract({ x: tile.hexCoords.col, y: tile.hexCoords.row }).getNormalized();
      const biome = requireBiomeTypeFromId(tile.biome);
      const existingBiome = this.exploredTiles.get(normalized.x)?.get(normalized.y);
      if (existingBiome === biome) {
        continue;
      }

      this.writeExploredTileFromProjection(normalized.x, normalized.y, biome);
      syncedTileCount += 1;
    }

    return syncedTileCount;
  }

  private writeExploredTileFromProjection(col: number, row: number, biome: BiomeType): Promise<void> {
    if (!this.exploredTiles.has(col)) {
      this.exploredTiles.set(col, new Map());
    }

    this.exploredTiles.get(col)!.set(row, biome);
    this.bumpTerrainGenerationForHex(col, row);
    gameWorkerManager.updateExploredTile(col, row, biome);
    this.invalidateAllChunkCachesContainingHex(col, row);
    return this.invalidateVisualTerrainPageForLiveTile(col, row);
  }

  private touchPreparedTerrainCache(chunkKey: string) {
    const existingIndex = this.preparedTerrainCacheOrder.indexOf(chunkKey);
    if (existingIndex !== -1) {
      this.preparedTerrainCacheOrder.splice(existingIndex, 1);
    }
    this.preparedTerrainCacheOrder.push(chunkKey);
  }

  private removePreparedTerrainForChunk(startRow: number, startCol: number): void {
    const chunkKey = chunkKeyOf(startRow, startCol);
    this.preparedTerrainCache.delete(chunkKey);
    this.preparedTerrainCacheOrder = this.preparedTerrainCacheOrder.filter((key) => key !== chunkKey);
  }

  private ensurePreparedTerrainCacheLimit() {
    const { evictedKeys, limitedByPinning } = computeTerrainCacheEvictions(
      this.preparedTerrainCacheOrder,
      this.pinnedChunkKeys,
      this.maxPreparedTerrainCacheSize,
    );

    for (const key of evictedKeys) {
      this.preparedTerrainCache.delete(key);
    }

    // Rebuild the order array without evicted keys (preserves relative order).
    if (evictedKeys.length > 0) {
      const evictedSet = new Set(evictedKeys);
      this.preparedTerrainCacheOrder = this.preparedTerrainCacheOrder.filter((k) => !evictedSet.has(k));
    }

    if (limitedByPinning) {
      console.warn(
        `[CACHE] Unable to evict prepared terrain below limit because pinned chunks exceed capacity (${this.maxPreparedTerrainCacheSize})`,
      );
    }
  }

  private getRenderHexCapacity(): number {
    return Math.max(1, this.renderChunkSize.width * this.renderChunkSize.height);
  }

  private shouldRejectTerrainCacheSnapshot(totalCachedTerrainInstances: number): boolean {
    return shouldRejectCachedTerrainSnapshot({
      totalCachedTerrainInstances,
      renderHexCapacity: this.getRenderHexCapacity(),
      minCoverageFraction: this.minCachedTerrainCoverageFraction,
    });
  }

  private shouldRejectExploredTerrainCacheSnapshot(
    cachedExploredTerrainInstances: number,
    expectedExploredTerrainInstances: number,
  ): boolean {
    return shouldRejectCachedExploredTerrainSnapshot({
      cachedExploredTerrainInstances,
      expectedExploredTerrainInstances,
      minRetentionFraction: this.minCachedExploredRetentionFraction,
      minExpectedExploredInstances: this.minExpectedExploredForCacheValidation,
    });
  }

  private isExploredBiomeCacheKey(biomeKey: string): boolean {
    const normalizedKey = biomeKey.toLowerCase();
    return normalizedKey !== "outline" && normalizedKey !== "none";
  }

  private getTerrainFingerprintForChunk(startRow: number, startCol: number): string {
    const bounds = getRenderBounds(startRow, startCol, this.renderChunkSize, this.chunkSize);
    const fingerprintEntries: Array<{
      biomeKey: string;
      col: number;
      row: number;
      occupied: boolean;
      surfacePresentation?: EtherealSurface;
    }> = [];

    for (let row = bounds.minRow; row <= bounds.maxRow; row++) {
      for (let col = bounds.minCol; col <= bounds.maxCol; col++) {
        const biome = this.exploredTiles.get(col)?.get(row) ?? this.landUnderMist(col, row);
        if (!biome) continue;

        const { occupied, surfacePresentation } = this.readTerrainCell(col, row);
        fingerprintEntries.push({ biomeKey: biome, col, row, occupied, surfacePresentation });
      }
    }

    return createWorldmapTerrainFingerprint(fingerprintEntries);
  }

  private computeChunkBounds(startRow: number, startCol: number) {
    return resolveTerrainPresentationWorldBounds({
      startRow,
      startCol,
      renderSize: this.renderChunkSize,
      chunkSize: this.chunkSize,
    });
  }

  private combineChunkBounds(
    first: { box: Box3; sphere: Sphere },
    second: { box: Box3; sphere: Sphere },
  ): { box: Box3; sphere: Sphere } {
    const box = first.box.clone().union(second.box);
    const sphere = new Sphere();
    box.getBoundingSphere(sphere);
    return { box, sphere };
  }

  private applySceneChunkBounds(bounds: { box: Box3; sphere: Sphere } | undefined): void {
    this.currentChunkBounds = bounds;
    this.structureManager.setChunkBounds(bounds);
  }

  private updateCurrentChunkBounds(startRow: number, startCol: number) {
    const bounds = this.computeChunkBounds(startRow, startCol);
    this.applySceneChunkBounds(bounds);

    // Register chunk bounds with centralized visibility manager
    const chunkKey = chunkKeyOf(startRow, startCol);
    this.visibilityManager?.registerChunk(chunkKey, bounds);
  }

  private shouldDelayChunkSwitch(cameraPosition: Vector3): boolean {
    if (this.currentChunk !== "null") {
      const origin = readChunkKey(this.currentChunk);
      if (origin) {
        const { startRow: currentChunkStartRow, startCol: currentChunkStartCol } = origin;
        const focusChunkSelection = resolveWorldmapChunkFromWorldPosition({
          worldX: cameraPosition.x,
          worldZ: cameraPosition.z,
          chunkSize: this.chunkSize,
        });

        if (focusChunkSelection.chunkKey !== this.currentChunk) {
          const hysteresisDecision = resolveWorldmapChunkHysteresis({
            focusCol: focusChunkSelection.focusCol,
            focusRow: focusChunkSelection.focusRow,
            currentChunkStartRow,
            currentChunkStartCol,
            chunkSize: this.chunkSize,
            renderSize: this.renderChunkSize,
          });

          if (hysteresisDecision.shouldStayInCurrentChunk) {
            return true;
          }
        }
      }
    }

    return shouldDelayWorldmapChunkSwitch({
      hasChunkSwitchAnchor: this.hasChunkSwitchAnchor,
      lastChunkSwitchPosition: this.lastChunkSwitchPosition,
      cameraPosition,
      chunkSize: this.chunkSize,
      hexSize: HEX_SIZE,
      chunkSwitchPadding: this.chunkSwitchPadding,
    });
  }

  private getChunkCenter(startRow: number, startCol: number): { row: number; col: number } {
    return getChunkCenterAligned(startRow, startCol, this.chunkSize);
  }

  private resolveChunkKeyForHexPosition(position: { col: number; row: number }): string {
    return resolveWorldmapChunkFromHexPosition({
      col: position.col,
      row: position.row,
      chunkSize: this.chunkSize,
    }).chunkKey;
  }

  private async prewarmShortcutChunk(targetChunkKey: string): Promise<void> {
    if (!targetChunkKey || targetChunkKey === "null") {
      return;
    }

    try {
      await this.syncProjectionTilesForChunk(targetChunkKey);
      const origin = readChunkKey(targetChunkKey);
      if (!origin) {
        return;
      }
      const { startRow: targetStartRow, startCol: targetStartCol } = origin;

      // Fire-and-forget surrounding prewarm to reduce edge pop-in on cross-chunk tabbing.
      this.getSurroundingChunkKeys(targetStartRow, targetStartCol).forEach((chunkKey) => {
        void this.syncProjectionTilesForChunk(chunkKey);
      });
    } catch (error) {
      if (import.meta.env.DEV) {
        console.warn("[WorldMap] Shortcut chunk prewarm failed", { targetChunkKey, error });
      }
    }
  }

  private waitForShortcutCameraSettle(transitionDurationSeconds: number): Promise<void> {
    const settleDelayMs = Math.max(0, Math.round(transitionDurationSeconds * 1000) + 16);
    if (settleDelayMs === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => window.setTimeout(resolve, settleDelayMs));
  }

  private unregisterChunkOnNextFrame(chunkKey: string): void {
    if (!chunkKey || chunkKey === "null") {
      return;
    }

    const runUnregister = () => {
      if (this.currentChunk !== chunkKey) {
        this.visibilityManager?.unregisterChunk(chunkKey);
      }
    };

    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(runUnregister);
      return;
    }

    window.setTimeout(runUnregister, 0);
  }

  private getCameraGroundIntersection(): Vector3 {
    const camera = this.controls.object;
    const origin = this.cameraPositionScratch.copy(camera.position as Vector3);
    const direction = this.cameraDirectionScratch.copy(this.controls.target).sub(origin);

    if (Math.abs(direction.y) < 0.001) {
      return this.cameraGroundIntersectionScratch.copy(this.controls.target);
    }

    const t = -origin.y / direction.y;
    if (!Number.isFinite(t) || t < 0) {
      return this.cameraGroundIntersectionScratch.copy(this.controls.target);
    }

    this.cameraGroundIntersectionScratch.copy(direction.multiplyScalar(t)).add(origin);
    return this.cameraGroundIntersectionScratch;
  }

  public requestChunkRefresh(force: boolean = false, reason: WorldmapForceRefreshReason = "default"): number {
    if (this.isSwitchedOff) {
      return this.chunkRefreshRequestToken;
    }

    requestWorldmapChunkRefreshToken(this.chunkRefreshRuntimeState);
    this.pendingChunkRefreshReasons.add(reason);
    this.pendingChunkRefreshUiReason = resolvePendingChunkRefreshUiReason({
      currentReason: this.pendingChunkRefreshUiReason,
      isShortcutArmySelectionInFlight: this.isShortcutArmySelectionInFlight,
    });
    if (force) {
      this.pendingChunkRefreshForce = true;
    }

    const debounceMs = resolveWorldmapChunkRefreshDebounceMs({ force, reason });
    this.scheduleChunkRefreshExecution(debounceMs);
    return this.chunkRefreshRequestToken;
  }

  private consumePendingChunkRefreshReasons(): string {
    const reasons = [...this.pendingChunkRefreshReasons].sort();
    this.pendingChunkRefreshReasons.clear();
    if (reasons.length > 0) {
      return reasons.join("+");
    }

    if (import.meta.env.DEV) {
      console.error("[WorldmapPerf] scheduled chunk refresh has no attributed trigger");
    }
    return "unattributed_scheduled_refresh";
  }

  private waitForRequestedChunkRefresh(requestToken: number): Promise<void> {
    return waitForWorldmapRequestedChunkRefresh({
      isSwitchedOff: () => this.isSwitchedOff,
      requestToken,
      state: this.chunkRefreshRuntimeState,
    });
  }

  private scheduleChunkRefreshExecution(requestedDelayMs: number): void {
    const scheduledToken = this.chunkRefreshRequestToken;
    scheduleWorldmapChunkRefreshTimer({
      clearTimeoutFn: (timeoutId) => window.clearTimeout(timeoutId),
      nowMs: performance.now(),
      onTimer: () => {
        void this.flushChunkRefresh(scheduledToken);
      },
      requestedDelayMs,
      setTimeoutFn: (callback, delayMs) => window.setTimeout(callback, delayMs),
      state: this.chunkRefreshRuntimeState,
    });
  }

  private async flushChunkRefresh(scheduledToken: number): Promise<void> {
    const shouldForce = this.pendingChunkRefreshForce;
    const refreshReason = this.pendingChunkRefreshUiReason;
    this.pendingChunkRefreshForce = false;
    this.pendingChunkRefreshUiReason = "default";

    await runWorldmapChunkRefreshExecution({
      executeRefresh: async () => {
        const triggerReason = this.consumePendingChunkRefreshReasons();
        await this.updateVisibleChunks(shouldForce, { reason: refreshReason, triggerReason });
      },
      onError: (error) => {
        console.error("[WorldMap] Chunk refresh failed:", error);
      },
      onExecutionComplete: ({ executionToken, hasNewerRequest, latestToken }) => {
        this.emitZoomHardeningTelemetry("refresh_applied", {
          executionToken,
          latestToken,
          hasNewerRequest,
        });
      },
      onRescheduleWhileRunning: ({ latestToken, scheduledToken: queuedScheduledToken }) => {
        this.emitZoomHardeningTelemetry("refresh_rescheduled", {
          scheduledToken: queuedScheduledToken,
          latestToken,
        });
      },
      onSuperseded: ({ executionToken, latestToken, scheduledToken: queuedScheduledToken }) => {
        this.emitZoomHardeningTelemetry("refresh_superseded", {
          scheduledToken: queuedScheduledToken,
          latestToken,
          executionToken,
        });
      },
      scheduledToken,
      scheduleRerun: () => {
        this.scheduleChunkRefreshExecution(0);
      },
      state: this.chunkRefreshRuntimeState,
    });
  }

  async updateVisibleChunks(force: boolean, options: WorldmapVisibleChunkUpdateOptions): Promise<boolean> {
    if (this.isSwitchedOff) {
      return false;
    }
    // A camera that panned beyond the origin's reach has the world drawn again around it, which updates the chunks.
    if (this.reachWorldOrigin(this.getCameraTargetHex())) {
      return false;
    }
    const layerRevision = this.layerRevision;

    await waitForChunkTransitionToSettle(
      () => this.globalChunkSwitchPromise,
      (error) => console.warn(`Previous global chunk switch failed:`, error),
      { isSwitchedOff: () => this.isSwitchedOff },
    );

    if (layerRevision !== this.layerRevision) return false;
    const focusPoint = this.getCameraGroundIntersection().clone();
    const triggerReason = options.triggerReason;
    const chunkDecision = resolveWarpTravelVisibleChunkDecision({
      isSwitchedOff: this.isSwitchedOff,
      focusPoint,
      chunkSize: this.chunkSize,
      hexSize: HEX_SIZE,
      currentChunk: this.currentChunk,
      force,
      reason: options.reason,
      shouldDelayChunkSwitch: this.shouldDelayChunkSwitch(focusPoint),
    });

    if (chunkDecision.action === "noop" && !chunkDecision.shouldPrefetch) {
      this.traceChunk("chunk_transition_noop", {
        reason: options.reason,
        focusPoint: {
          x: focusPoint.x,
          y: focusPoint.y,
          z: focusPoint.z,
        },
      });
      return false;
    }

    if (chunkDecision.shouldPrefetch) {
      this.prefetchDirectionalChunks(focusPoint);
    }

    if (chunkDecision.action === "switch_chunk") {
      const { chunkKey, startCol, startRow } = chunkDecision;
      if (chunkKey === null || startCol === null || startRow === null) {
        return false;
      }
      const transitionToken = this.claimNextChunkTransitionToken();
      const committed = await runWorldmapChunkTransition({
        state: this.chunkTransitionRuntimeState,
        transitionPromise: this.performChunkSwitch(
          chunkKey,
          startCol,
          startRow,
          force,
          transitionToken,
          triggerReason,
          focusPoint.clone(),
        ),
      });
      if (committed) this.replanSelectedArmyOrdersForChunk();
      return committed;
    }

    if (chunkDecision.action === "refresh_current_chunk") {
      const { chunkKey, startCol, startRow } = chunkDecision;
      if (chunkKey === null || startCol === null || startRow === null) {
        return false;
      }
      const transitionToken = this.claimNextChunkTransitionToken();
      const liveEntityActions = getLiveWorldmapEntityActions();
      this.actionPathsTransitionToken = resolveEntityActionPathsTransitionTokenForForcedRefresh({
        selectedEntityId: liveEntityActions.selectedEntityId,
        actionPathCount: liveEntityActions.actionPaths.size,
        currentChunk: this.currentChunk,
        targetChunk: chunkKey,
        nextTransitionToken: transitionToken,
        previousTransitionToken: this.actionPathsTransitionToken,
      });
      return runWorldmapChunkTransition({
        state: this.chunkTransitionRuntimeState,
        transitionPromise: this.refreshCurrentChunk(chunkKey, startCol, startRow, transitionToken, triggerReason),
      });
    }

    return false;
  }

  private prepareChunkPresentation(input: {
    chunkKey: string;
    startCol: number;
    startRow: number;
    surroundingChunks: string[];
  }) {
    return prepareWarpTravelChunk<PreparedTerrainChunk | null>({
      chunkKey: input.chunkKey,
      syncProjectionTiles: (targetChunkKey) => this.syncProjectionTilesForChunk(targetChunkKey),
      onChunkPrepared: (preparedChunkKey) => {
        this.hydratedChunkRefreshes.delete(preparedChunkKey);
      },
      onPhaseTimeout: (info) => this.handleChunkPresentationTimeout(info),
      phaseTimeoutMs: WORLDMAP_CHUNK_PHASE_TIMEOUT_MS,
      prewarmChunkAssets: (targetChunkKey) => this.prewarmChunkAssets(targetChunkKey),
      prepareTerrainChunk: (targetStartRow, targetStartCol, height, width) =>
        this.prepareTerrainChunk(targetStartRow, targetStartCol, height, width),
      renderSize: this.renderChunkSize,
      startCol: input.startCol,
      startRow: input.startRow,
      surroundingChunks: input.surroundingChunks,
      updatePinnedChunks: (chunkKeys) => this.updatePinnedChunks(chunkKeys),
    });
  }

  private commitOwnedChunkSwitchTerrain(input: {
    chunkKey: string;
    preparedTerrain: PreparedTerrainChunk;
    transitionToken: number;
  }): Promise<number | null> {
    return commitOwnedWorldmapPreparedTerrain({
      preparedTerrain: input.preparedTerrain,
      targetChunk: input.chunkKey,
      transitionToken: input.transitionToken,
      getCurrentTransitionToken: () => this.chunkTransitionToken,
      getRecoveryTransitionToken: (timedOutTransitionToken) => {
        const recoveryAuthority = this.terrainTimeoutRecoveryAuthority;
        return recoveryAuthority?.timedOutTransitionToken === timedOutTransitionToken
          ? recoveryAuthority.recoveryTransitionToken
          : null;
      },
      isSwitchedOff: () => this.isSwitchedOff,
      scheduleCommit: async (commit) => (await this.schedulePreparedTerrainCommit("critical", commit)) ?? null,
      commitChunkAuthority: (targetChunkKey) => this.commitCurrentChunkAuthority(targetChunkKey),
      applyPreparedTerrain: (preparedTerrain) =>
        this.applyPreparedTerrainChunk(preparedTerrain as PreparedTerrainChunk),
    });
  }

  private scheduleCommittedChunkManagerCatchUp(
    targetChunkKey: string,
    managerOptions: WorldmapManagerCatchUpOptions,
  ): Promise<void> {
    return this.updateCriticalManagersForChunk(targetChunkKey, managerOptions);
  }

  private async performChunkSwitch(
    chunkKey: string,
    startCol: number,
    startRow: number,
    force: boolean,
    transitionToken: number,
    triggerReason: string,
    switchPosition?: Vector3,
  ) {
    let exactTerrainPreparation: WorldmapExactTerrainPreparation<PreparedWorldmapChunkRuntime> | null = null;

    try {
      const {
        effectiveForce,
        oldChunk,
        oldChunkCoordinates,
        previousPinnedChunks,
        reversalRefreshDecision,
        surroundingChunks,
      } = prepareWorldmapChunkSwitchRuntime({
        chunkKey,
        currentChunk: this.currentChunk,
        force,
        getSurroundingChunkKeys: (targetStartRow, targetStartCol) =>
          this.getSurroundingChunkKeys(targetStartRow, targetStartCol),
        invalidateTerrainCaches: (targetChunkKey, options) =>
          this.aggressivelyInvalidateChunkTerrainCaches(targetChunkKey, options),
        lastChunkSwitchMovement: this.lastChunkSwitchMovement,
        lastChunkSwitchPosition: this.lastChunkSwitchPosition
          ? {
              x: this.lastChunkSwitchPosition.x,
              z: this.lastChunkSwitchPosition.z,
            }
          : null,
        pinnedChunkKeys: this.pinnedChunkKeys,
        prepareBounds: ({ oldChunkCoordinates, startCol, startRow, targetChunkKey }) => {
          const targetBounds = this.computeChunkBounds(startRow, startCol);
          this.visibilityManager?.registerChunk(targetChunkKey, targetBounds);
          this.applySceneChunkBounds(
            oldChunkCoordinates
              ? this.combineChunkBounds(this.computeChunkBounds(...oldChunkCoordinates), targetBounds)
              : targetBounds,
          );
        },
        removePreparedTerrainForChunk: (targetStartRow, targetStartCol) =>
          this.removePreparedTerrainForChunk(targetStartRow, targetStartCol),
        startCol,
        startRow,
        switchPosition: switchPosition
          ? {
              x: switchPosition.x,
              z: switchPosition.z,
            }
          : null,
      });

      exactTerrainPreparation = this.exactTerrainPreparations.start({
        chunkKey,
        transitionToken,
        prepare: () =>
          this.prepareChunkPresentation({
            chunkKey,
            startCol,
            startRow,
            surroundingChunks,
          }),
      });

      this.startChunkSwitchTerrainShell({
        chunkKey,
        startCol,
        startRow,
        transitionToken,
      });

      const { projectionSyncSucceeded, preparedTerrain } = await exactTerrainPreparation.promise;

      if (projectionSyncSucceeded && preparedTerrain) this.chunkRecoveryProgress.markProgress();

      let managerCatchUpPromise: Promise<void> | null = null;
      const finalizeResult = await finalizeWarpTravelChunkSwitch({
        projectionSyncSucceeded,
        isCurrentTransition: transitionToken === this.chunkTransitionToken,
        targetChunk: chunkKey,
        previousChunk: oldChunk,
        currentChunk: this.currentChunk,
        previousPinnedChunks,
        oldChunkCoordinates,
        startRow,
        startCol,
        force: effectiveForce,
        transitionToken,
        preparedTerrain,
        commitPreparedTerrain: (nextPreparedTerrain) =>
          this.commitOwnedChunkSwitchTerrain({
            chunkKey,
            preparedTerrain: nextPreparedTerrain as PreparedTerrainChunk,
            transitionToken,
          }),
        updatePinnedChunks: (chunkKeys) => this.updatePinnedChunks(chunkKeys),
        unregisterChunk: (targetChunkKey) => this.unregisterVisibilityChunk(targetChunkKey),
        restorePreviousChunkVisuals: (oldStartRow, oldStartCol) =>
          this.restorePreviousChunkVisualsAfterRollback(oldStartRow, oldStartCol),
        clearSceneChunkBounds: () => this.clearSceneChunkBounds(),
        forceVisibilityUpdate: () => this.forceVisibilityManagerUpdate(),
        updateCurrentChunkBounds: (targetStartRow, targetStartCol) =>
          this.updateCurrentChunkBounds(targetStartRow, targetStartCol),
        scheduleManagerCatchUp: (targetChunkKey, managerOptions) => {
          managerCatchUpPromise = this.scheduleCommittedChunkManagerCatchUp(targetChunkKey, {
            ...managerOptions,
            triggerReason,
          });
        },
        unregisterPreviousChunkOnNextFrame: (targetChunkKey) => this.queueChunkVisibilityUnregister(targetChunkKey),
      });

      if (finalizeResult.status !== "committed") {
        return false;
      }
      await managerCatchUpPromise;
      if (switchPosition) {
        this.hasChunkSwitchAnchor = true;
        this.lastChunkSwitchMovement = reversalRefreshDecision.nextMovementVector ?? this.lastChunkSwitchMovement;
        this.lastChunkSwitchPosition = new Vector3(switchPosition.x, 0, switchPosition.z);
      }

      if (oldChunk === "null") {
        // Cold-start chunk commits can land before exact-fetch results are applied.
        // Queue one same-chunk hydrated refresh so a hard reload converges like
        // the post-overlay/dashboard path instead of switching on stale terrain.
        this.scheduleHydratedChunkRefresh(chunkKey);
      }
      return true;
    } finally {
      if (exactTerrainPreparation) {
        this.exactTerrainPreparations.release(exactTerrainPreparation);
      }
    }
  }

  private async refreshCurrentChunk(
    chunkKey: string,
    startCol: number,
    startRow: number,
    transitionToken: number,
    triggerReason: string,
  ) {
    const refreshAreaKey = this.getRenderAreaKeyForChunk(chunkKey);

    const surroundingChunks = this.getSurroundingChunkKeys(startRow, startCol);
    this.removePreparedTerrainForChunk(startRow, startCol);
    const refreshCommitStatus = await runWorldmapRefreshRuntime({
      commitRefresh: async ({ preparedTerrain, projectionSyncSucceeded }) => {
        const commitDecision = resolveSameChunkRefreshCommit({
          refreshToken: transitionToken,
          currentRefreshToken: this.chunkTransitionToken,
          currentChunk: this.currentChunk,
          targetChunk: chunkKey,
          preparedTerrain,
        });

        return handleWorldmapRefreshCommitRuntime({
          chunkKey,
          commitPreparedTerrain: (nextPreparedTerrain) => {
            return this.schedulePreparedTerrainCommit("critical", () => {
              this.applyPreparedTerrainChunk(nextPreparedTerrain as PreparedTerrainChunk);
              this.updateCurrentChunkBounds(startRow, startCol);
            });
          },
          force: true,
          preparedTerrain,
          refreshDecision: commitDecision,
          runImmediateCriticalManagerCatchUp: (targetChunkKey, options) =>
            this.updateCriticalManagersForChunk(targetChunkKey, { ...options, triggerReason }),
          projectionSyncSucceeded,
          transitionToken,
        });
      },
      prepareChunk: () =>
        this.prepareChunkPresentation({
          chunkKey,
          startCol,
          startRow,
          surroundingChunks,
        }),
      onPreparedTerrainReady: () => this.chunkRecoveryProgress.markProgress(),
      refreshAreaKey,
      suppressedAreaKeys: this.hydratedRefreshSuppressionAreaKeys,
    });
    return refreshCommitStatus === "committed";
  }

  private createCriticalManagerStallRecoveryResolver(
    chunkKey: string,
    stalledTransitionToken: number | undefined,
  ): CriticalManagerStallRecoveryResolver {
    let recoveryInput: WorldmapManagerChunkRecoveryInput | null = null;
    let recoveryDetails: Record<string, unknown> = {};
    let shouldScheduleRecoveryRefresh = false;

    const resolveRecoveryInput = () => {
      if (recoveryInput) {
        return recoveryInput;
      }

      const transitionToken = stalledTransitionToken ?? this.chunkTransitionToken;
      const recoveryDecision = this.invalidateChunkTransitionAuthorityAfterStall(transitionToken);
      recoveryDetails = {
        stalledTransitionToken: transitionToken,
        recoveryTransitionToken: recoveryDecision.recoveryTransitionToken,
        invalidatedStaleTransition: recoveryDecision.shouldInvalidateTimedOutTransition,
      };
      shouldScheduleRecoveryRefresh = recoveryDecision.shouldInvalidateTimedOutTransition;
      recoveryInput = {
        chunkKey: shouldScheduleRecoveryRefresh ? chunkKey : "null",
        transitionToken: recoveryDecision.recoveryTransitionToken,
      };
      return recoveryInput;
    };

    return {
      resolveRecoveryInput,
      getRecoveryDetails: () => recoveryDetails,
      shouldScheduleRecoveryRefresh: () => shouldScheduleRecoveryRefresh,
    };
  }

  private async updateCriticalManagersForChunk(chunkKey: string, options: WorldmapManagerCatchUpOptions) {
    if (
      !shouldRunManagerUpdate({
        transitionToken: options?.transitionToken,
        expectedTransitionToken: this.chunkTransitionToken,
        currentChunk: this.currentChunk,
        targetChunk: chunkKey,
      })
    ) {
      return;
    }

    let failures: WorldmapCriticalManagerCatchUpFailure[] = [];
    const criticalManagerRecovery = this.createCriticalManagerStallRecoveryResolver(chunkKey, options?.transitionToken);

    try {
      failures = await runWorldmapCriticalManagerCatchUp({
        managers: [
          {
            label: "army",
            prewarm: () => this.armyManager.prewarmChunkAssets(chunkKey),
            recover: () =>
              this.armyManager.recoverChunkUpdateAfterStall(criticalManagerRecovery.resolveRecoveryInput()),
            run: () => this.armyManager.updateChunk(chunkKey, options),
          },
          {
            label: "structure",
            prewarm: () => this.structureManager.prewarmChunkAssets(chunkKey),
            recover: () =>
              this.structureManager.recoverChunkUpdateAfterStall(criticalManagerRecovery.resolveRecoveryInput()),
            run: () => this.structureManager.updateChunk(chunkKey, options),
          },
        ],
        timeoutMs: WORLDMAP_CHUNK_PHASE_TIMEOUT_MS,
      });
    } finally {
      this.retryPendingHoverLabelRecovery("critical_manager_catch_up");
    }

    handleWorldmapCriticalManagerCatchUpFailures({
      chunkKey,
      failures,
      onManagerFailure: (failure) => {
        console.error(`[CHUNK SYNC] Critical ${failure.label} manager failed for chunk ${chunkKey}`, failure.reason);
      },
      scheduleRecovery: (failedChunkKey, failingManagers) => {
        if (!criticalManagerRecovery.shouldScheduleRecoveryRefresh()) {
          return;
        }

        this.recoverChunkStreamingAfterStall({
          reason: "critical_manager_failure",
          chunkKey: failedChunkKey,
          details: {
            failingManagers,
            ...criticalManagerRecovery.getRecoveryDetails(),
          },
          refreshReason: "manager_recovery",
        });
      },
    });
    if (failures.length === 0) this.chunkRecoveryProgress.markProgress();
  }

  private async prewarmChunkAssets(chunkKey: string): Promise<void> {
    await Promise.all([
      this.structureManager.prewarmChunkAssets(chunkKey),
      this.armyManager.prewarmChunkAssets(chunkKey),
    ]);
  }

  private scheduleExploreAssetPrewarm(): void {
    afterWorldInteractive(() => {
      if (this.explorePrewarmCancelled || this.compilePipelines.blocksFrames?.()) return;
      this.explorePrewarmHandle = window.setTimeout(() => {
        this.explorePrewarmHandle = null;
        void this.warmWhatPlayDrawsNext(EXPLORE_PREWARM_STEP_GAP_MS);
      }, 1_500);
    });
  }

  private async warmWhatPlayDrawsNext(stepGapMs: number): Promise<void> {
    await this.prepareRealmAhead();
    await this.runExploreAssetPrewarm(stepGapMs);
  }

  private async runExploreAssetPrewarm(stepGapMs: number): Promise<void> {
    const steps: Array<() => Promise<void>> = [
      () => this.mapSiteManager.prewarmExploreSites(),
      () => this.structureManager.prewarmExploreModels(),
      () => this.armyManager.prewarmExploreModels(),
      ...(configManager.isFrontier() ? [() => this.spireManager.prewarmExploreModel()] : []),
    ];
    for (const step of steps) {
      if (this.explorePrewarmCancelled) return;
      try {
        await step();
      } catch (error) {
        if (!this.explorePrewarmCancelled) {
          console.warn("[WorldMap] Idle explore asset prewarm step failed", error);
        }
      }
      if (stepGapMs === 0) continue;
      await new Promise<void>((resolve) => {
        if (this.explorePrewarmCancelled) {
          resolve();
          return;
        }
        this.explorePrewarmHandle = window.setTimeout(() => {
          this.explorePrewarmHandle = null;
          resolve();
        }, stepGapMs);
      });
    }
  }

  public advanceGameEnd(frame: ReturnType<typeof endgameFrame>, delta: number): void {
    this.syncEndingLand(delta);
    if (frame.phase === "live") {
      if (this.veilIsNear()) this.spireManager.prepareGameEnd();
      this.spireManager.advanceGameEnd(frame, delta, this.camera, null);
      return;
    }
    let sparedHex = null;
    const viewer = accountAddress();
    if (configManager.isFrontier() && viewer !== null) {
      const owned = this.game.store.structuresOwnedBy(configManager.getActiveGameId(), viewer);
      const realm = [...owned].find((row) => isExpeditionRealm(this.game.store, row));
      const position = realm ? structureMapPosition(this.game.store, realm) : null;
      if (position && position.alt === activeMapLayer())
        sparedHex = { col: position.x - FELT_CENTER(), row: position.y - FELT_CENTER() };
    }
    this.spireManager.advanceGameEnd(frame, delta, this.camera, sparedHex);
  }

  private syncEndingLand(delta: number): void {
    const mistCanBreak = !this.isSwitchedOff && !useWorldAppearanceStore.getState().reducedMotion;
    const ending = observeEndingLand({ mistCanBreak, landIsReady: this.endingLandIsReady });
    if (ending !== this.endingLand) this.showEndingLand(ending);
    this.landRing?.update(delta);
  }

  private showEndingLand(ending: EndingLand): void {
    this.endingLand = ending;
    if (ending === "hidden") this.hideLandUnderMist();
    else this.showLandUnderMist();
    if (ending === "held") void this.prepareEndingLand();
    if (ending === "breaking") this.breakTheMist();
    if (ending === "clear") this.clearLandRing();
    this.proceduralTerrain.setLandLifted(ending === "clear");
  }

  private showLandUnderMist(): void {
    if (this.landShown) return;
    this.landShown = true;
    this.requestChunkRefresh(true);
  }

  private hideLandUnderMist(): void {
    this.landShown = false;
    this.underMist.clear();
    this.clearLandRing();
    this.requestChunkRefresh(true);
  }

  private async prepareEndingLand(): Promise<void> {
    const ring = new LandRevealRing();
    this.landRing = ring;
    this.endingLandIsReady = false;
    this.scene.add(ring.mesh);
    await Promise.all([
      ring.prepare(this.compilePipelines, this.scene),
      this.waitForRequestedChunkRefresh(this.chunkRefreshRequestToken),
    ]);
    this.endingLandIsReady = this.landRing === ring;
  }

  private breakTheMist(): void {
    const winner = configManager.raceWinner();
    if (winner === null || !this.landRing) return;
    const centre = this.getCameraGroundIntersection();
    const sweep = {
      centre: { x: centre.x, z: centre.z },
      reach: this.visibleGroundReach(centre),
      seconds: SEASON_ENDING_TIMING.ring,
    };
    this.proceduralTerrain.sweepLand(sweep);
    this.landRing.play(sweep, ASPECT_HEX[winner]);
  }

  private clearLandRing(): void {
    this.landRing?.dispose();
    this.landRing = null;
  }

  private visibleGroundReach(centre: Vector3): number {
    const camera = this.controls.object;
    const reaches = SCREEN_CORNERS.map(([x, y]) => {
      const ray = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position);
      if (ray.y >= 0) return LAND_RING_REACH.most;
      const along = -camera.position.y / ray.y;
      return Math.hypot(camera.position.x + ray.x * along - centre.x, camera.position.z + ray.z * along - centre.z);
    });
    return Math.min(LAND_RING_REACH.most, Math.max(LAND_RING_REACH.least, ...reaches));
  }

  /**
   * The veil plays at the game's end, and in Frontier at every day's end (use-day-end-store): its model and shaders
   * load as either nears. Asked once per block second, not every frame.
   */
  private veilIsNear(): boolean {
    const now = getBlockTimestamp().currentBlockTimestamp;
    if (now === this.veilCheckedAt) return false;
    this.veilCheckedAt = now;
    if (veilIsNear(configManager.getSeasonConfig().endAt, now)) return true;
    if (!configManager.isFrontier()) return false;
    const rules = readExpeditionRules(this.game.store, configManager.getActiveGameId());
    const today = rules ? dayOf(rules, now) : null;
    return today !== null && veilIsNear(today.end, now);
  }

  public override onFrameRendered(): void {
    super.onFrameRendered();
    this.mapPlates.update(this.camera, window.innerWidth, window.innerHeight);
    const { arrival, visualTerrainWindow } = this;
    if (
      arrival?.ready &&
      visualTerrainWindow &&
      this.proceduralTerrain.getPresentedPageKeys().includes(visualTerrainWindow.centerPageKey)
    ) {
      this.releaseArrival();
      arrival.drawn();
    }
  }

  private releaseArrival(): void {
    const arrival = this.arrival;
    if (!arrival) return;
    this.arrival = undefined;
    if (arrival.refresh) void this.requestVisualTerrainCompositeCommit();
  }

  private readonly drawSiteContacts = (contacts: GroundContacts) => {
    this.armyManager.drawContacts(contacts);
    this.structureManager.drawContacts(contacts);
    this.mapSiteManager.drawContacts(contacts);
    this.spireManager.drawContacts(contacts);
  };

  update(deltaTime: number) {
    const animationContext = this.getAnimationVisibilityContext();
    this.syncWorldmapZoomSnapshot(deltaTime);
    this.showDarkPassage();
    super.update(deltaTime);
    runWithFrameWorkOwner("armies:update", () =>
      this.armyManager.update(deltaTime, animationContext, this.animationsPaused),
    );
    this.structureManager.updateAnimations(deltaTime, animationContext, this.animationsPaused);
    this.mapSiteManager.updateAnimations(deltaTime, animationContext, this.animationsPaused);
    this.spireManager.update(this.animationsPaused ? 0 : deltaTime, this.camera);
    this.syncTerrainGridFocus();
    if (!this.animationsPaused) {
      this.syncTerrainMovementInteractions();
      this.proceduralTerrain.setGroundLightStrength(
        groundLightStrength(this.currentCameraLayer === 0, this.worldAtmosphereController.shownProgress),
      );
      this.proceduralTerrain.update(deltaTime, this.camera, this.mainDirectionalLight, this.drawSiteContacts);
      this.combatPresentationRuntime.update(deltaTime);
      this.armyManager.showAims(this.ownAttacks());
      this.fxManager.update(deltaTime, this.camera);
      this.selectedHexManager.update(deltaTime);
      this.orderTargetRing.update(deltaTime);
      this.highlightHexManager.updatePulse();
    }
    if (!this.cameraOwnedByFlight) this.updateCameraTargetHexThrottled?.();
    this.runPendingHoverLabelRecoveryFrame();
    this.terrainVisibilityHealthMonitor.tick({
      isWorldmapScene: this.sceneManager.getCurrentScene() === SceneName.WorldMap,
      isSwitchedOff: this.isSwitchedOff,
      currentChunk: this.currentChunk,
      currentChunkBox: this.currentChunkBounds?.box ?? null,
    });
  }

  private syncTerrainMovementInteractions(): void {
    this.armyManager.collectVisibleTerrainMovementInteractions(this.terrainMovementInteractionBuffer);
    this.proceduralTerrain.setMovementInteractions(this.terrainMovementInteractionBuffer);
  }

  private syncWorldmapZoomSnapshot(deltaTime: number): void {
    // The flight owns the camera: the coordinator must not pull the distance back toward its own target.
    if (this.cameraOwnedByFlight) return;
    const zoomFrame = this.zoomCoordinator.tick({
      actualDistance: this.getCurrentCameraDistance(),
      deltaMs: deltaTime * 1000,
      nowMs: performance.now(),
    });
    if (zoomFrame.didMove) {
      zoomTowardCursor(this.camera, this.controls.target, this.zoomCursor, () =>
        this.positionWorldmapCameraAtDistance(zoomFrame.snapshot.actualDistance),
      );
      this.notifyControlsChanged();
    } else if (zoomFrame.snapshot.status === "idle") {
      this.zoomCursor = null;
    }

    this.publishWorldmapZoomSnapshot(zoomFrame.snapshot);
  }

  private emitZoomHardeningTelemetry(event: string, payload: Record<string, unknown>): void {
    if (!VERBOSE_LOGS_ENABLED) {
      return;
    }

    console.info("[WorldMap Hardening]", {
      event,
      ...payload,
    });
  }

  private buildChunkTraceState(extra: Record<string, unknown> = {}): Record<string, unknown> {
    const liveEntityActions = getLiveWorldmapEntityActions();
    const currentAreaKey = this.currentChunk !== "null" ? this.getRenderAreaKeyForChunk(this.currentChunk) : null;
    const connectionState = useConnectionStore.getState();

    return {
      currentChunk: this.currentChunk,
      currentAreaKey,
      isChunkTransitioning: this.isChunkTransitioning,
      hasGlobalChunkSwitchPromise: this.globalChunkSwitchPromise !== null,
      chunkTransitionToken: this.chunkTransitionToken,
      chunkRefreshRequestToken: this.chunkRefreshRequestToken,
      chunkRefreshAppliedToken: this.chunkRefreshAppliedToken,
      chunkRefreshRunning: this.chunkRefreshRunning,
      chunkRefreshRerunRequested: this.chunkRefreshRerunRequested,
      pinnedChunkKeys: Array.from(this.pinnedChunkKeys),
      pinnedRenderAreas: Array.from(this.pinnedRenderAreas),
      hydratedChunkRefreshes: Array.from(this.hydratedChunkRefreshes),
      hoveredHex: liveEntityActions.hoveredHex,
      selectedEntityId: liveEntityActions.selectedEntityId,
      actionPathCount: liveEntityActions.actionPaths.size,
      lastSpatialUpdateAgeMs: Math.max(0, Date.now() - connectionState.lastSpatialUpdate),
      ...extra,
    };
  }

  private traceChunk(event: WorldmapChunkTraceEvent, details: Record<string, unknown> = {}): void {
    const isErrorEvent =
      event === "chunk_presentation_timeout" ||
      event === "chunk_recovery_scheduled" ||
      event === "chunk_recovery_executed";

    if (isErrorEvent) {
      console.warn(formatWorldmapChunkWarning(event, details));
    }

    if (VERBOSE_LOGS_ENABLED) console.debug("[WorldmapChunkTrace]", event, this.buildChunkTraceState(details));
  }

  public clearTileEntityCache() {
    this.clearQueuedPrefetchState();
    this.pinnedRenderAreas.clear();
    this.clearCache();
    // Also clear the interactive hexes when clearing the entire cache
    this.interactiveHexManager.clearHexes();
  }

  destroy() {
    this.explorePrewarmCancelled = true;
    if (this.explorePrewarmHandle !== null) {
      clearTimeout(this.explorePrewarmHandle);
      this.explorePrewarmHandle = null;
    }
    this.logInteractionDebug("destroy_called", {
      existingStoreSubscriptionCount: this.storeSubscriptions.length,
      ...this.getInteractionDebugSnapshot(),
    });
    this.onSwitchOff();
    this.syncUrlChangedListenerLifecycle("destroy");
    this.resetZoomHardeningRuntimeState();
    uninstallWorldmapDebugHooks(window);
    if (this.chunkRecoveryTimeout !== null) {
      clearTimeout(this.chunkRecoveryTimeout);
      this.chunkRecoveryTimeout = null;
    }
    this.clearVisualTerrainPresentations();
    this.currentHexGridTask = null;

    this.disposeStoreSubscriptions();
    this.disposeWorldUpdateSubscriptions();
    this.unsubscribeWorldSpatialProjection?.();
    this.unsubscribeWorldSpatialProjection = undefined;
    this.unbindMapSelection?.();
    this.unbindMapSelection = undefined;
    this.pendingArmyMovementVisualLifecycleDisposers.forEach((dispose) => dispose());
    this.pendingArmyMovementVisualLifecycleDisposers.clear();
    this.pendingExploreLatencyActions.clear();
    if (this.handleTransactionProgress) {
      this.game.network?.provider?.off("transactionProgress", this.handleTransactionProgress);
    }

    destroyWorldmapOwnedManagers({
      armyManager: this.armyManager,
      structureManager: this.structureManager,
      spireManager: this.spireManager,
      mapSiteManager: this.mapSiteManager,
      deepArenaManager: this.deepArenaManager,
      fxManager: this.fxManager,
    });
    this.mapPlates.dispose();
    this.stopFollowingFights.forEach((stop) => stop());
    this.pointerOrderTip.dispose();
    this.updateCameraTargetHexThrottled?.cancel();
    this.refreshVisualTerrainWindowThrottled?.cancel();
    this.minimapCameraMoveThrottled?.cancel();
    this.controls.removeEventListener("change", this.handleWorldmapControlsChange);
    forgetCameraView();
    window.removeEventListener("resize", this.handleTerrainViewportResize);
    window.removeEventListener("minimapCameraMove", this.minimapCameraMoveHandler as EventListener);
    window.removeEventListener("minimapZoom", this.minimapZoomHandler as EventListener);
    window.removeEventListener(ARMY_SELECT_REQUEST_EVENT, this.armySelectRequestHandler);
    window.removeEventListener(LAYER_VIEW_REQUEST_EVENT, this.layerViewRequestHandler);
    window.removeEventListener(PLACE_VIEW_REQUEST_EVENT, this.placeViewRequestHandler);
    window.removeEventListener(ORDER_REQUEST_EVENT, this.orderRequestHandler);
    window.removeEventListener(DEPLOY_ON_MAP_EVENT, this.deployOnMapHandler);
    this.keyboardOpenedOff?.();
    this.keyboardOpenedOff = null;
    this.clearCache();

    this.hoverLabelManager.dispose();
    this.disposeWorldmapInteractionRuntime();

    if (this.visibilityChangeHandler) {
      document.removeEventListener("visibilitychange", this.visibilityChangeHandler);
      this.visibilityChangeHandler = undefined;
    }
    this.chunkWorkQueue.dispose();
    this.proceduralTerrain.dispose();
    this.strategicMarkers.dispose();

    super.destroy();
  }

  private syncUrlChangedListenerLifecycle(phase: "setup" | "switchOff" | "destroy"): void {
    const listenerDecision = resolveUrlChangedListenerLifecycle({
      phase,
      isUrlChangedListenerAttached: this.isUrlChangedListenerAttached,
    });

    if (listenerDecision.shouldAttach) {
      window.addEventListener("urlChanged", this.urlChangedHandler);
    }

    if (listenerDecision.shouldDetach) {
      window.removeEventListener("urlChanged", this.urlChangedHandler);
    }

    this.isUrlChangedListenerAttached = listenerDecision.nextIsUrlChangedListenerAttached;
  }

  private async selectNextArmy(): Promise<void> {
    const account = accountAddress();
    if (this.selectableArmies.length === 0 || account === null) return;
    await this.runShortcutArmySelection(async () => {
      // Find the next army that can actually be selected.
      let attempts = 0;
      while (attempts < this.selectableArmies.length) {
        this.armyIndex = (this.armyIndex + 1) % this.selectableArmies.length;
        const army = this.selectableArmies[this.armyIndex];
        // Skip armies whose last order has no outcome yet.
        if (this.hasOrderInFlight(army.entityId)) {
          attempts++;
          continue;
        }

        // Skip armies that can't actually act right now (not enough stamina,
        // in battle cooldown). Lands Tab only on units the user could submit
        // a move from — prevents the "selected but tx will fail" trap.
        if (!this.canArmyAct(army.entityId)) {
          attempts++;
          continue;
        }

        const resolvedPosition = this.getArmyDisplayPosition(army.entityId);
        if (!resolvedPosition) {
          if (import.meta.env.DEV) {
            console.warn(`[WorldMap] Selectable army missing from spatial projection (entityId=${army.entityId})`);
          }
          attempts++;
          continue;
        }
        await this.focusAndSelectArmy(army.entityId, resolvedPosition, account, "shortcut");
        // Always stop on this army — don't skip to the next one,
        // which would cause the camera to flicker between positions.
        break;
      }
      // If no army can take an order, do nothing
    });
  }

  /**
   * Shows the army the HUD asked for: the player's request to look at it, so the camera frames it in the map's open area,
   * in sight or not, and selects it. Asked with a site (a coach step's target), both are framed and the site's card opens
   * with the army as its actor. The framing can cross into another chunk, so it runs as the Tab shortcut does: the chunk
   * under the framed view switches at once, without the delay a pan's switch waits out.
   */
  private async selectRequestedArmy({ entityId, forSite }: ArmySelectRequest): Promise<void> {
    const account = accountAddress();
    const position = this.getArmyDisplayPosition(entityId);
    if (account === null || !position) return;
    const army = Position.fromNormalized({ x: position.col, y: position.row });
    await this.runShortcutArmySelection(async () => {
      const crossLayer = this.canDiveToContractHex(contractHexOf(position));
      const landed = await this.focusAndSelectArmy(entityId, position, account, "show");
      if (!landed || getLiveWorldmapEntityActions().selectedEntityId !== entityId) return;
      if (!crossLayer || forSite) {
        await this.frameOnOpenMap(forSite ? [army, forSite] : [army], "show", entityId);
      }
      if (!forSite || getLiveWorldmapEntityActions().selectedEntityId !== entityId) return;
      const site = forSite.getContract();
      this.openTargetCardForSelectedArmy({ col: site.x, row: site.y });
    });
  }

  /**
   * Frames hexes in the map's open area, between the HUD's columns and above its order bubbles, instead of the screen's
   * centre, which those cover: their midpoint lands at the open area's centre, at the same zoom and angle.
   */
  private frameOnOpenMap(positions: Position[], reason: CameraNavigation, armyId?: ID): Promise<void> {
    verboseLog("[Worldmap] camera frames for", reason);
    return new Promise((framed) => {
      requestFrameOrTimeout(() => {
        if (this.sceneManager.getCurrentScene() === SceneName.WorldMap)
          this.centerOnOpenMap(
            this.middleOf(positions.map(cameraHexOf)),
            armyId === undefined ? null : this.labelOverTile(armyId, cameraHexOf(positions[0])),
          );
        framed();
      });
    });
  }

  private labelOverTile(armyId: ID, tile: HexPosition): LabelOver | null {
    const height = this.mapPlates.armyTokenHeight(armyId);
    if (height === null) return null;
    const foot = placePositionOnTerrain(
      this.hexSpace.positionForHex(tile),
      this.getTerrainSurface(),
      ARMY_PLATE_HEIGHT,
    );
    return { foot, height };
  }

  private middleOf(hexes: HexPosition[]): Vector3 {
    this.reachWorldOrigin(hexes[0]);
    const points = hexes.map((hex) => this.hexSpace.positionForHex(hex));
    return points
      .reduce((sum, point) => sum.add(new Vector3(point.x, point.y, point.z)), new Vector3())
      .divideScalar(points.length);
  }

  private async focusAndSelectArmy(
    entityId: number,
    resolvedPosition: { col: number; row: number },
    account: ContractAddress,
    camera: CameraNavigation | null,
  ): Promise<boolean> {
    const target = contractHexOf(resolvedPosition);
    const crossesLayer = camera !== null && this.canDiveToContractHex(target);
    const moveToArmy = (reason: CameraNavigation) =>
      this.moveCameraToMapPosition(
        Position.fromNormalized({ x: resolvedPosition.col, y: resolvedPosition.row }),
        reason,
        SHORTCUT_NAVIGATION_DURATION_SECONDS,
      );
    if (camera) {
      if (crossesLayer) {
        const from = this.currentCameraContractHex();
        if (from) {
          const landed = await this.viewThroughSpire(from, target);
          if (!landed) return false;
        }
      } else if (camera !== "show" || this.standsInAnotherChunk(resolvedPosition)) {
        moveToArmy(camera);
        try {
          await this.refreshChunksAfterShortcutNavigation(resolvedPosition, SHORTCUT_NAVIGATION_DURATION_SECONDS);
        } catch (error) {
          if (import.meta.env.DEV) {
            console.error(
              `[WorldMap] Failed to update visible chunks while cycling armies (entityId=${entityId}):`,
              error,
            );
          }
        }
      }
    }

    this.handleHexSelection(resolvedPosition, true);
    let selectionSucceeded = this.onArmySelection(entityId, account, {
      deferDuringChunkTransition: false,
    });

    if (!selectionSucceeded) {
      if (camera === "show" && !crossesLayer) moveToArmy(camera);
      try {
        await this.updateVisibleChunks(true, {
          reason: "shortcut",
          triggerReason: "army_shortcut_selection_fallback",
        });
      } catch (error) {
        if (import.meta.env.DEV) {
          console.warn(`[WorldMap] Forced chunk refresh failed while selecting army (entityId=${entityId}):`, error);
        }
      }

      selectionSucceeded = this.onArmySelection(entityId, account, {
        deferDuringChunkTransition: false,
      });
    }

    if (selectionSucceeded) {
      this.state.setLeftNavigationView(LeftView.EntityView);
    } else {
      // Army not yet rendered in this chunk — queue recovery so it gets
      // selected once the chunk finishes loading instead of skipping it.
      this.queueArmySelectionRecovery(entityId, account);
      this.state.setLeftNavigationView(LeftView.EntityView);
    }
    return true;
  }

  /**
   * Shortcut selections hold chunk refreshes on the shortcut's reason until the camera and chunks settle, so the chunk
   * the jump lands in switches at once, without a pan's switch delay or refresh debounce.
   */
  private async runShortcutArmySelection(select: () => Promise<void>): Promise<void> {
    this.isShortcutArmySelectionInFlight = true;
    if (this.chunkRefreshTimeout !== null || this.chunkRefreshRunning) {
      this.pendingChunkRefreshUiReason = resolvePendingChunkRefreshUiReason({
        currentReason: this.pendingChunkRefreshUiReason,
        isShortcutArmySelectionInFlight: true,
      });
    }

    try {
      await select();
    } finally {
      await settleWorldmapShortcutSelectionProtection({
        awaitActiveChunkSwitch: this.globalChunkSwitchPromise
          ? async () => {
              await this.globalChunkSwitchPromise;
            }
          : undefined,
        awaitRequestedRefresh: (requestToken) => this.waitForRequestedChunkRefresh(requestToken),
        currentRefreshToken: this.chunkRefreshRequestToken,
        hasGlobalChunkSwitchPromise: this.globalChunkSwitchPromise !== null,
        hasPendingChunkRefreshTimer: this.chunkRefreshTimeout !== null,
        isChunkRefreshRunning: this.chunkRefreshRunning,
        warn: (message, error) => {
          console.warn(message, error);
        },
      });

      this.isShortcutArmySelectionInFlight = false;
      if (
        shouldResetWorldmapShortcutRefreshUiReason({
          hasGlobalChunkSwitchPromise: this.globalChunkSwitchPromise !== null,
          hasPendingChunkRefreshTimer: this.chunkRefreshTimeout !== null,
          isChunkRefreshRunning: this.chunkRefreshRunning,
        })
      ) {
        this.pendingChunkRefreshUiReason = "default";
      }
    }
  }

  private standsInAnotherChunk(position: { col: number; row: number }): boolean {
    return this.currentChunk === "null" || this.currentChunk !== this.resolveChunkKeyForHexPosition(position);
  }

  private async refreshChunksAfterShortcutNavigation(
    targetPosition: { col: number; row: number },
    transitionDurationSeconds: number,
  ): Promise<void> {
    const targetChunkKey = this.resolveChunkKeyForHexPosition(targetPosition);
    const chunkChanged = this.standsInAnotherChunk(targetPosition);
    const forceChunkRefresh = shouldForceShortcutNavigationRefresh({
      isShortcutNavigation: true,
      transitionDurationSeconds,
      chunkChanged,
    });

    if (!chunkChanged) {
      return;
    }

    void this.prewarmShortcutChunk(targetChunkKey);
    await this.waitForShortcutCameraSettle(transitionDurationSeconds);

    const switched = await this.updateVisibleChunks(forceChunkRefresh, {
      reason: "shortcut",
      triggerReason: "shortcut_navigation",
    });
    if (
      shouldRunShortcutForceFallback({
        isShortcutNavigation: true,
        chunkChanged,
        initialSwitchSucceeded: switched,
      })
    ) {
      await this.updateVisibleChunks(true, {
        reason: "shortcut",
        triggerReason: "shortcut_navigation_fallback",
      });
    }
  }

  private updateSelectableArmies(armies: SelectableArmy[]) {
    this.selectableArmies = armies;
    if (this.armyIndex >= armies.length) {
      this.armyIndex = 0;
    }
    this.letGoOfLostSelection();
  }

  /**
   * The tile the order at hand goes to, ringed on the map in its order's colour until the order goes: Deploy's tile,
   * whether the player picked it or the sheet took the first open one (audit hud 12: "nothing names the target"), and
   * on a phone the pinned order's tile, the one the same tap again sends it to. The pointer's hover ring stays its own.
   */
  private markOrderTarget(): void {
    const { selectedEntityId, hoveredHex, actionPaths } = getLiveWorldmapEntityActions();
    const deploying =
      selectedEntityId === null || selectedEntityId === undefined ? null : this.deployTileOf(selectedEntityId);
    const target = deploying ?? (this.hudCarriesOrderVerb() ? hoveredHex : null);
    if (!target) {
      this.orderTargetRing.hideHover();
      return;
    }
    const path = actionPaths.get(ActionPaths.posKey(target, true));
    const color = new Color(
      resolveHighlightLayerPalette(deploying ? ActionType.CreateArmy : path && ActionPaths.getActionType(path))
        .endpointColor,
    );
    this.orderTargetRing.setHoverColor(color, color);
    const { x, z } = getWorldPositionForHex(target);
    this.orderTargetRing.showHover(x, z);
  }

  /**
   * The selected army's walk drawn in full, and its route to the tile under the pointer before the order, as HoMM and
   * Humankind preview a move (owner, 30 October 2026, "ok for A yes", reports/army-path-3.md): only a route the army
   * would walk, a Move or an Explore.
   */
  private showSelectedArmyRoutes(): void {
    const army = this.selectedArmyId();
    this.armyManager.setSelectedArmy(army);
    const { hoveredHex, actionPaths } = getLiveWorldmapEntityActions();
    const path = army !== null && hoveredHex ? actionPaths.get(ActionPaths.posKey(hoveredHex, true)) : undefined;
    const actionType = path && ActionPaths.getActionType(path);
    const walks = actionType === ActionType.Move || actionType === ActionType.Explore;
    this.armyManager.previewRoute(
      army,
      path && walks ? path.map(({ hex }) => Position.fromContract({ x: hex.col, y: hex.row })) : null,
    );
  }

  private ownAttacks(): Aim[] {
    const offered = this.offeredAttack();
    const fought = this.combatPresentationRuntime.ownAttacks();
    const newestLast = [...(offered ? [offered] : []), ...this.sentAttacks(), ...fought];
    return [...new Map(newestLast.map((aim) => [aim.army, aim])).values()];
  }

  private sentAttacks(): Aim[] {
    return this.selectableArmies.flatMap(({ entityId }) => {
      const target = inFlight("army", entityId)?.target;
      if (target === undefined) return [];
      const from = this.getArmyDisplayPosition(entityId);
      const to = this.getArmyDisplayPosition(target) ?? this.getStructureHexPosition(target);
      return from && to
        ? [
            {
              army: Number(entityId),
              from: getWorldPositionForHex(from),
              to: getWorldPositionForHex(to),
              isStriking: false,
            },
          ]
        : [];
    });
  }

  private attackTile(): HexPosition | null {
    const surface = usePopoverStore.getState().surface;
    return surface && ATTACK_SURFACES.has(surface.id) ? this.quickAttackTile : selectedArmyTarget();
  }

  private offeredAttack(): Aim | null {
    const army = this.selectedArmyId();
    const tile = this.attackTile();
    const from = army === null || !tile ? undefined : this.getArmyDisplayPosition(army);
    if (army === null || !tile || !from) return null;
    const path = getLiveWorldmapEntityActions().actionPaths.get(ActionPaths.posKey(tile));
    return path && ActionPaths.getActionType(path) === ActionType.Attack
      ? {
          army: Number(army),
          from: getWorldPositionForHex(from),
          to: getWorldPositionForHex(sceneHexOf(tile)),
          isStriking: false,
        }
      : null;
  }

  /** A selected army that is gone lets go of the map, what the map drew for it with it (letGoOfLostSelection). */
  private letGoOfLostSelection(): void {
    letGoOfLostSelection(this.game.store, () => this.clearEntitySelection());
  }

  private handleEntityActionsStoreUpdate(
    nextEntityActions: WorldmapStoreState["entityActions"],
    previousEntityActions?: WorldmapStoreState["entityActions"],
  ): void {
    if (!this.isInteractionOwner()) {
      this.logInteractionDebug("entity_actions_update_ignored_without_ownership", {
        previousSelectedEntityId: previousEntityActions?.selectedEntityId,
        nextSelectedEntityId: nextEntityActions.selectedEntityId,
        previousActionPathCount: previousEntityActions?.actionPaths.size ?? 0,
        nextActionPathCount: nextEntityActions.actionPaths.size,
        ...this.getInteractionDebugSnapshot(),
      });
      return;
    }

    this.syncEntityActionPathsTransitionToken();
    this.logInteractionDebug("entity_actions_store_update", {
      previousSelectedEntityId: previousEntityActions?.selectedEntityId,
      nextSelectedEntityId: nextEntityActions.selectedEntityId,
      previousActionPathCount: previousEntityActions?.actionPaths.size ?? 0,
      nextActionPathCount: nextEntityActions.actionPaths.size,
      nextHoveredHex: nextEntityActions.hoveredHex,
      ...this.getInteractionDebugSnapshot(),
    });

    if (this.isSceneExitInteractionResetInProgress) {
      this.logInteractionDebug("entity_actions_update_ignored_during_switch_off", {
        nextSelectedEntityId: nextEntityActions.selectedEntityId,
        nextActionPathCount: nextEntityActions.actionPaths.size,
        ...this.getInteractionDebugSnapshot(),
      });
      return;
    }

    if (
      nextEntityActions.hoveredHex !== previousEntityActions?.hoveredHex ||
      nextEntityActions.selectedEntityId !== previousEntityActions?.selectedEntityId
    )
      this.markOrderTarget();
    if (
      nextEntityActions.hoveredHex !== previousEntityActions?.hoveredHex ||
      nextEntityActions.selectedEntityId !== previousEntityActions?.selectedEntityId ||
      nextEntityActions.actionPaths !== previousEntityActions?.actionPaths
    )
      this.showSelectedArmyRoutes();

    if (this.isMissingActionPathOwnershipState()) {
      this.logInteractionDebug("clearing_entity_selection_for_missing_ownership", {
        nextSelectedEntityId: nextEntityActions.selectedEntityId,
        nextActionPathCount: nextEntityActions.actionPaths.size,
        ...this.getInteractionDebugSnapshot(),
      });
      this.clearEntitySelection();
      return;
    }

    if (
      shouldClearEntitySelectionForEntityActionTransition(
        previousEntityActions?.selectedEntityId,
        nextEntityActions.selectedEntityId,
      )
    ) {
      this.logInteractionDebug("clearing_entity_selection_for_defined_to_null_transition", {
        previousSelectedEntityId: previousEntityActions?.selectedEntityId,
        nextSelectedEntityId: nextEntityActions.selectedEntityId,
        ...this.getInteractionDebugSnapshot(),
      });
      this.clearEntitySelection();
    }
  }

  /** The worldmap zooms through its coordinator so bands and refreshes stay in step; MapControls must not. */
  private lockMapControlsZoom(): void {
    this.controls.enableZoom = false;
  }

  private syncMapLayer(): void {
    const alt = activeMapLayer();
    if (this.renderedMapLayer === alt) return;
    this.renderedMapLayer = alt;
    this.proceduralTerrain.setSurfacePresentation(alt ? "ethereal" : "world");
    this.redrawWorld("map_layer_changed");
  }

  /**
   * Drops everything the map drew and draws the world again from the facts, around the camera: when the layer shown
   * changes, and when the floating origin moves under what was drawn.
   */
  private redrawWorld(triggerReason: "map_layer_changed" | "world_origin_moved"): void {
    this.resetLayerStreamingState();
    this.resetLayerPresentations();
    this.seedStrategicMarkers();
    this.refreshTerrainPropOccupancy();
    this.updateEntityActionPaths(new Map());
    this.highlightHexManager.highlightHexes([]);
    this.highlightHexManager.setTeachHex(null);
    this.lightLessonTarget(lessonShownOnMap());
    this.hoverLabelManager.onHexLeave();
    this.hoverMapSite(null);
    this.interactiveHexManager.clearHexes();
    this.interactiveHexWindowKey = null;
    if (!this.isSwitchedOff) {
      void Promise.all([
        this.refreshVisualTerrainWindowFromCamera(),
        this.updateVisibleChunks(true, { reason: "default", triggerReason }),
      ]).catch((error) => {
        console.error("[WorldmapScene] Failed to redraw the world", error);
      });
    }
  }

  private resetLayerStreamingState(): void {
    this.terrainVisibilityHealthMonitor.reset();
    this.visualTerrainGeneration += 1;
    this.layerRevision += 1;
    this.chunkTransitionToken += 1;
    this.globalChunkSwitchPromise = null;
    this.isChunkTransitioning = false;
    this.terrainTimeoutRecoveryAuthority = null;
    this.exactTerrainPreparations.clear();
    this.cancelHexGridComputation?.();
    this.cancelHexGridComputation = undefined;
    this.clearStreamingWorkState();
    this.clearQueuedPrefetchState();
    this.clearCache();
  }

  private resetLayerPresentations(): void {
    this.pinnedRenderAreas.clear();
    this.hydratedChunkRefreshes.clear();
    this.hydratedRefreshSuppressionAreaKeys.clear();
    this.showSelectedHexRing(useUIStore.getState().selectedHex);
    this.armyManager.resetLayer();
    this.structureManager.resetLayer();
    this.mapSiteManager.resetLayer();
    this.strategicMarkers.clear();
  }

  private registerStoreSubscriptions() {
    if (this.storeSubscriptions.length > 0) {
      this.logInteractionDebug("store_subscriptions_registration_skipped", {
        existingStoreSubscriptionCount: this.storeSubscriptions.length,
        ...this.getInteractionDebugSnapshot(),
      });
      return;
    }

    this.storeSubscriptions = registerWorldmapStoreBridge({
      facts: this.game.store,
      onSelectableArmiesChanged: (selectableArmies) => this.updateSelectableArmies(selectableArmies),
      onPlayerStructuresChanged: (playerStructures) => this.updatePlayerStructures(playerStructures),
      onIncomingTroopArrivalsChanged: (publicIncomingTroopArrivalsByStructure) => {
        this.structureManager.setIncomingTroopArrivalsByStructure(publicIncomingTroopArrivalsByStructure);
      },
      onEntityActionsChanged: (nextEntityActions, previousEntityActions) => {
        this.handleEntityActionsStoreUpdate(nextEntityActions, previousEntityActions);
        if (this.isFrontierHud() && nextEntityActions.actionPaths !== previousEntityActions?.actionPaths)
          this.refreshAttackTargets();
        this.refreshSelectedPlate();
      },
      onSelectedHexChanged: (selectedHex) => this.showSelectedTile(selectedHex),
    });
    this.storeSubscriptions.push(
      bindOwnershipRings({
        store: this.game.store,
        projection: this.worldSpatialProjection,
        rings: this.ownershipRings,
      }),
    );
    this.storeSubscriptions.push(reportSelectedArmy(this.worldSpatialProjection));
    this.storeSubscriptions.push(
      useUIStore.subscribe(
        (state) => state.selectedHex,
        () => this.publishSelectedHexOnScreen(),
      ),
    );
    this.storeSubscriptions.push(useChainTimeStore.subscribe(() => this.followSelectedArmyReach()));
    this.storeSubscriptions.push(
      useUIStore.subscribe(
        (state) => state.isSpectating,
        (spectating) => {
          if (!spectating) return;
          this.updateEntityActionPaths(new Map());
          this.highlightHexManager.highlightHexes([]);
          usePopoverStore.getState().close("army-deployment");
        },
      ),
    );
    this.storeSubscriptions.push(
      useUIStore.subscribe(
        (state) => state.mapLayer,
        () => this.syncMapLayer(),
      ),
    );
    this.storeSubscriptions.push(followLessonOnMap((lesson) => this.showMapLesson(lesson)));
    this.showMapLesson(lessonShownOnMap());
    this.storeSubscriptions.push(followArmyPowerUps((entityId) => this.playArmyPowerUp(entityId)));
    this.storeSubscriptions.push(offerSelectedArmyOrdersAtOutcome((entityId) => this.offerOrdersAtOutcome(entityId)));
    this.storeSubscriptions.push(onPlayRouteBootStarted(() => this.announceEntryReadinessWhileShown()));
    this.syncMapLayer();
    this.bindRouteOwnedRefreshLifecycle();
    this.bindPersistedZoomPreferenceLifecycle();

    this.logInteractionDebug("store_subscriptions_registered", {
      registeredSubscriptionCount: this.storeSubscriptions.length,
      ...this.getInteractionDebugSnapshot(),
    });
    this.syncStateFromStore();
  }

  private bindRouteOwnedRefreshLifecycle(): void {
    this.storeSubscriptions.push(
      useUIStore.subscribe(
        (state) => state.showBlankOverlay,
        (showBlankOverlay) => {
          if (showBlankOverlay) {
            return;
          }

          const playRoute = parsePlayRoute(window.location);
          if (playRoute?.scene !== "map" || playRoute.col === null || playRoute.row === null) {
            return;
          }

          this.moveCameraToURLLocation({ requestRefresh: false });
          this.refreshRouteOwnedChunkState();
        },
      ),
    );
  }

  // Applies zoom-preference changes coming from the settings UI while the
  // worldmap is active. Settled scene zooms write the same distance back to
  // the store, which the target-distance guard turns into a no-op.
  private bindPersistedZoomPreferenceLifecycle(): void {
    this.storeSubscriptions.push(
      useCameraZoomStore.subscribe(
        (state) => state.worldmapDistance,
        () => {
          const distance = this.resolvePreferredWorldmapCameraDistance();
          if (Math.abs(distance - this.zoomCoordinator.getSnapshot().targetDistance) < 0.05) {
            return;
          }

          this.applyWorldmapZoomIntent({ type: "snap_to_distance", distance });
        },
      ),
    );
  }

  private refreshRouteOwnedChunkState(): void {
    void this.updateVisibleChunks(true, { reason: "default", triggerReason: "route_owned_refresh" }).catch((error) => {
      console.error("[WorldMap] Route-owned refresh failed:", error);
    });
  }

  private disposeStoreSubscriptions() {
    if (this.storeSubscriptions.length === 0) {
      this.logInteractionDebug("store_subscriptions_dispose_skipped", {
        existingStoreSubscriptionCount: this.storeSubscriptions.length,
        ...this.getInteractionDebugSnapshot(),
      });
      return;
    }

    this.logInteractionDebug("store_subscriptions_disposing", {
      existingStoreSubscriptionCount: this.storeSubscriptions.length,
      ...this.getInteractionDebugSnapshot(),
    });

    disposeWorldmapStoreBridge({
      subscriptions: this.storeSubscriptions,
      onDisposeError: (error) => {
        console.warn("[WorldMap] Failed to unsubscribe store listener", error);
      },
    });
    this.storeSubscriptions = [];
    this.logInteractionDebug("store_subscriptions_disposed", {
      remainingStoreSubscriptionCount: this.storeSubscriptions.length,
      ...this.getInteractionDebugSnapshot(),
    });
  }

  private syncStateFromStore() {
    syncWorldmapStoreBridgeState({
      facts: this.game.store,
      isInteractionOwner: this.isInteractionOwner(),
      onSkippedWithoutOwnership: () => {
        this.logInteractionDebug("sync_state_from_store_skipped_without_ownership", {
          ...this.getInteractionDebugSnapshot(),
        });
      },
      onSelectableArmiesChanged: (selectableArmies) => this.updateSelectableArmies(selectableArmies),
      onPlayerStructuresChanged: (playerStructures) => this.updatePlayerStructures(playerStructures),
      onIncomingTroopArrivalsChanged: (publicIncomingTroopArrivalsByStructure) => {
        this.structureManager.setIncomingTroopArrivalsByStructure(publicIncomingTroopArrivalsByStructure);
      },
      onEntityActionStateSynced: () => this.syncEntityActionPathsTransitionToken(),
      hasMissingActionPathOwnership: () => this.isMissingActionPathOwnershipState(),
      clearEntitySelection: () => this.clearEntitySelection(),
      onSelectedHexChanged: (selectedHex) => this.showSelectedTile(selectedHex),
      onSynced: (uiState) => {
        this.logInteractionDebug("sync_state_from_store", {
          ...this.getInteractionDebugSnapshot(),
          selectedEntityId: uiState.entityActions.selectedEntityId,
          actionPathCount: uiState.entityActions.actionPaths.size,
          hoveredHex: uiState.entityActions.hoveredHex,
          selectedHex: uiState.selectedHex,
        });
      },
    });
  }

  private resetInteractionSelectionForSwitchOff(nextSceneName?: SceneName): void {
    const shouldResetSharedInteractionState = this.isInteractionOwner();
    this.logInteractionDebug("switch_off_reset_start", {
      nextSceneName,
      shouldResetSharedInteractionState,
      ...this.getInteractionDebugSnapshot(),
    });
    this.isSceneExitInteractionResetInProgress = true;

    try {
      this.putTileFactsAway();
      this.selectedHexManager.resetPosition();
      if (nextSceneName !== SceneName.Hexception) this.state.selectOnMap(null);
      this.state.setHoveredHex(null);
      this.highlightHexManager.highlightHexes([]);
      if (shouldResetSharedInteractionState) {
        resetWorldmapEntityActions();
      }
      this.actionPathsTransitionToken = null;
      this.previouslyHoveredHex = null;
      this.lastHoverReconciliation = null;
      this.pointerOrderTip.point(null);
      document.body.style.cursor = "default";
      this.applyContextualHoverPalette(null);
    } finally {
      this.isSceneExitInteractionResetInProgress = false;
    }

    this.logInteractionDebug("switch_off_reset_complete", {
      nextSceneName,
      shouldResetSharedInteractionState,
      ...this.getInteractionDebugSnapshot(),
    });
  }

  private claimInteractionOwnership(): void {
    worldmapInteractionOwnerInstanceId = this.interactionDebugInstanceId;
    this.logInteractionDebug("interaction_owner_claimed", {
      ownerInstanceId: worldmapInteractionOwnerInstanceId,
      ...this.getInteractionDebugSnapshot(),
    });
  }

  private releaseInteractionOwnership(reason: "switch_off" | "destroy"): void {
    const ownerBeforeRelease = worldmapInteractionOwnerInstanceId;
    if (this.isInteractionOwner()) worldmapInteractionOwnerInstanceId = null;
    this.logInteractionDebug("interaction_owner_released", {
      reason,
      ownerBeforeRelease,
      ownerAfterRelease: worldmapInteractionOwnerInstanceId,
      ...this.getInteractionDebugSnapshot(),
    });
  }

  private isInteractionOwner(): boolean {
    return worldmapInteractionOwnerInstanceId === this.interactionDebugInstanceId;
  }

  private getInteractionDebugSnapshot() {
    const liveEntityActions = getLiveWorldmapEntityActions();

    return {
      currentScene: this.sceneManager.getCurrentScene(),
      activeInteractionOwnerInstanceId: worldmapInteractionOwnerInstanceId,
      isInteractionOwner: this.isInteractionOwner(),
      selectedEntityId: liveEntityActions.selectedEntityId,
      actionPathCount: liveEntityActions.actionPaths.size,
      actionPathKeysSample: Array.from(liveEntityActions.actionPaths.keys()).slice(0, 6),
      hoveredActionHex: liveEntityActions.hoveredHex,
      selectedHex: this.state.selectedHex,
      chunkTransitionToken: this.chunkTransitionToken,
      actionPathsTransitionToken: this.actionPathsTransitionToken,
      isSwitchedOff: this.isSwitchedOff,
      isSceneExitInteractionResetInProgress: this.isSceneExitInteractionResetInProgress,
    };
  }

  private logInteractionDebug(event: string, details: Record<string, unknown>): void {
    if (!import.meta.env.DEV || !VERBOSE_LOGS_ENABLED) {
      return;
    }

    console.debug(`[WorldmapInteraction] ${event}`, {
      instanceId: this.interactionDebugInstanceId,
      ...details,
    });
  }

  private updatePlayerStructures(structures: Structure[]) {
    const previousTerrainOwnership = this.playerStructures
      .map(({ entityId }) => entityId.toString())
      .toSorted()
      .join(":");
    this.playerStructures = structures;
    if (this.structureIndex >= structures.length) {
      this.structureIndex = 0;
    }
    const nextTerrainOwnership = structures
      .map(({ entityId }) => entityId.toString())
      .toSorted()
      .join(":");
    if (previousTerrainOwnership !== nextTerrainOwnership) this.scheduleTerrainEcologyRefresh();
  }

  private selectNextRealmStructure() {
    const realmStructures = this.playerStructures.filter((structure) => structure.category === StructureType.Realm);
    if (realmStructures.length === 0) {
      return;
    }

    const currentId = this.state.structureEntityId;
    const currentIndex = realmStructures.findIndex((structure) => structure.entityId === currentId);
    const nextIndex = (currentIndex + 1) % realmStructures.length;
    const structure = realmStructures[nextIndex];

    const fullIndex = this.playerStructures.findIndex((candidate) => candidate.entityId === structure.entityId);
    if (fullIndex >= 0) {
      this.structureIndex = fullIndex;
    }

    const normalizedPosition = Position.fromContract({
      x: structure.position.x,
      y: structure.position.y,
    }).getNormalized();
    const sceneHex = { col: normalizedPosition.x, row: normalizedPosition.y };
    navigateToStructure(Position.fromContract(structure.position), "map");
    this.handleHexSelection(sceneHex, true);
    this.onStructureSelection(structure.entityId, sceneHex);

    const worldMapPosition = Position.fromContract(structure.position);
    this.state.setStructureEntityId(structure.entityId, {
      worldMapPosition,
      spectator: this.state.isSpectating,
    });

    this.moveCameraForStructureShortcut(
      worldMapPosition,
      normalizedPosition,
      structure.entityId,
      "cycling realm structures",
    );
  }

  private selectNextStructure() {
    this.structureIndex = utilSelectNextStructure(this.playerStructures, this.structureIndex, "map");
    if (this.playerStructures.length > 0) {
      const structure = this.playerStructures[this.structureIndex];
      const normalizedPosition = Position.fromContract({
        x: structure.position.x,
        y: structure.position.y,
      }).getNormalized();
      const sceneHex = { col: normalizedPosition.x, row: normalizedPosition.y };
      this.handleHexSelection(sceneHex, true);
      this.onStructureSelection(structure.entityId, sceneHex);
      const worldMapPosition = Position.fromContract(structure.position);
      this.state.setStructureEntityId(structure.entityId, {
        worldMapPosition,
        spectator: this.state.isSpectating,
      });
      this.moveCameraForStructureShortcut(
        worldMapPosition,
        normalizedPosition,
        structure.entityId,
        "cycling structures",
      );
    }
  }

  private moveCameraForStructureShortcut(
    worldMapPosition: Position,
    normalizedPosition: { x: number; y: number },
    entityId: ID,
    contextLabel: string,
  ): void {
    const target = contractHexOf({ col: normalizedPosition.x, row: normalizedPosition.y });
    if (this.isDivingTo(target)) return;
    if (this.canDiveToContractHex(target)) {
      const from = this.currentCameraContractHex();
      if (from) {
        void this.viewThroughSpire(from, target);
        return;
      }
    }
    this.moveCameraToMapPosition(worldMapPosition, "shortcut", SHORTCUT_NAVIGATION_DURATION_SECONDS);
    void this.refreshChunksAfterShortcutNavigation(
      { col: normalizedPosition.x, row: normalizedPosition.y },
      SHORTCUT_NAVIGATION_DURATION_SECONDS,
    ).catch((error) => {
      if (import.meta.env.DEV) {
        console.error(
          `[WorldMap] Failed to update visible chunks while ${contextLabel} (entityId=${entityId}):`,
          error,
        );
      }
    });
  }

  protected shouldEnableStormEffects(): boolean {
    // Disable storm effects for worldmap scene
    return true;
  }

  /**
   * Add a new combat relationship
   */
  private addCombatRelationship(attackerId: ID, defenderId: ID) {
    this.battleDirectionManager.addCombatRelationship(attackerId, defenderId);
  }

  /**
   * Recalculate arrow directions for a specific entity
   */
  private recalculateArrowsForEntity(entityId: ID) {
    this.battleDirectionManager.recalculateArrowsForEntity(entityId);
  }

  /**
   * Recalculate arrows for all entities that have relationships with the given entity
   */
  private recalculateArrowsForEntitiesRelatedTo(entityId: ID) {
    this.battleDirectionManager.recalculateArrowsForEntitiesRelatedTo(entityId);
  }
}
