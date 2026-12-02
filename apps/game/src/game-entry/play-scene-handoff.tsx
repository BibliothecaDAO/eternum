import { useEntryDestination } from "@/game-entry/entry-destination";
import { usePlayRouteBootSnapshot } from "@/game-entry/play-route-boot";
import { usePlayRouteReadinessStore } from "@/game-entry/play-route-readiness-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { buildMapResumeHref } from "@/play/navigation/play-route-boot-normalization";
import { buildPlayHref, parsePlayRoute } from "@/play/navigation/play-route";
import { markGameEntryMilestone } from "@/ui/layouts/game-entry-timeline";
import { Position } from "@bibliothecadao/eternum";
import { usePlayerStructures } from "@/hooks/helpers/use-structures";
import { useGame } from "@/hooks/context/game-context";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { FIRST_BUILD_MODELS } from "@/ui/features/frontier/build/first-build";
import { useEffect, useMemo, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { opensRealmFirst, resolveHexHandoff } from "./scene-handoff-target";
import { markWorldInteractive } from "./world-interactive";

export const PlaySceneHandoff = () => {
  const snapshot = usePlayRouteBootSnapshot();
  const readiness = usePlayRouteReadinessStore();
  const setShowBlankOverlay = useUIStore((state) => state.setShowBlankOverlay);
  const structureEntityId = useUIStore((state) => state.structureEntityId);
  const isSpectating = useUIStore((state) => state.isSpectating);
  const returnPosition = useUIStore((state) => state.worldMapReturnPosition);
  const playerStructures = usePlayerStructures();
  const { setup } = useGame();
  const buildingsRevision = useNativeRevision(FIRST_BUILD_MODELS);
  const destination = useEntryDestination();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const worldmapReadyMilestoneRef = useRef(false);
  const handoffStartedRef = useRef(false);
  const overlayDismissedRef = useRef(false);

  const playRoute = useMemo(() => parsePlayRoute({ pathname, search }), [pathname, search]);
  useEffect(() => {
    if (playRoute == null || snapshot.resolvedRequest == null || snapshot.resolvedRequest.entryMode !== "player") {
      return;
    }

    const first = playerStructures[0];
    if (playRoute.scene !== "map" || first === undefined) return;
    const placed = playRoute.col !== null || playRoute.row !== null;
    if (placed && (snapshot.phase === "ready" || playRoute.resumeScene !== null)) return;

    const realmFirst = opensRealmFirst(setup.store, first);
    if (realmFirst === undefined || (placed && !realmFirst)) return;

    const site = Position.fromContract({ x: first.position.x, y: first.position.y }).getNormalized();
    navigate(
      buildMapResumeHref({
        route: playRoute,
        resumeScene: realmFirst ? "hex" : (playRoute.resumeScene ?? null),
        col: site.x,
        row: site.y,
      }),
      { replace: true },
    );
    window.dispatchEvent(new Event("urlChanged"));
  }, [navigate, playRoute, playerStructures, snapshot.phase, snapshot.resolvedRequest, setup.store, buildingsRevision]);

  useEffect(() => {
    if (!readiness.worldmapReady || worldmapReadyMilestoneRef.current) {
      return;
    }

    worldmapReadyMilestoneRef.current = true;
    markGameEntryMilestone("worldmap-scene-ready");
    markGameEntryMilestone("renderer-scene-ready");
  }, [readiness.worldmapReady]);

  useEffect(() => {
    if (playRoute == null || snapshot.resolvedRequest == null || handoffStartedRef.current) return;
    // The map hands off to the realm view once it has converged; when it could not be drawn and the player opens
    // their realm instead, the hand-off goes ahead without it, from whatever route the boot was on.
    const mapHandsOff =
      snapshot.resolvedRequest.resumeScene === "hex" &&
      readiness.worldmapConverged &&
      playRoute.scene === "map" &&
      playRoute.bootMode === "map-first";
    if (!mapHandsOff && !readiness.mapSkipped) return;

    // The local view opens on a realm: the map waits until the entry knows which, and keeps the entry when there is
    // none to open.
    const handoff = resolveHexHandoff({
      entryMode: snapshot.resolvedRequest.entryMode,
      structureEntityId,
      isSpectating,
      returnPosition,
      destination,
    });
    if (handoff.kind === "wait") return;

    handoffStartedRef.current = true;
    if (handoff.kind === "stay-on-map") {
      navigate(buildPlayHref({ ...playRoute, bootMode: "direct", resumeScene: null }), { replace: true });
      window.dispatchEvent(new Event("urlChanged"));
      return;
    }
    markGameEntryMilestone("worldmap-navigation-started");
    navigate(
      buildPlayHref({
        ...playRoute,
        ...handoff.hex,
        scene: "hex",
        bootMode: "map-first",
        resumeScene: "hex",
      }),
      { replace: true },
    );
    window.dispatchEvent(new Event("urlChanged"));
  }, [
    readiness.worldmapConverged,
    readiness.mapSkipped,
    navigate,
    playRoute,
    snapshot.resolvedRequest,
    structureEntityId,
    isSpectating,
    returnPosition,
    destination,
  ]);

  // In a running game a scene that fails to open leaves the player on the scene they had, and the route goes back to
  // it; the HUD says what could not be drawn. (During the boot the doorway holds instead.)
  useEffect(() => {
    const failure = readiness.sceneFailure;
    if (snapshot.phase !== "ready" || !failure) return;
    // The address is read as it stands: the places move it without going through the router.
    const route = parsePlayRoute(window.location);
    if (route == null || route.scene !== failure.scene) return;
    navigate(
      buildPlayHref({
        ...route,
        scene: failure.scene === "map" ? "hex" : "map",
        bootMode: "direct",
        resumeScene: null,
      }),
      { replace: true },
    );
    window.dispatchEvent(new Event("urlChanged"));
  }, [navigate, readiness.sceneFailure, snapshot.phase]);

  useEffect(() => {
    if (snapshot.phase !== "ready" || overlayDismissedRef.current) return;
    overlayDismissedRef.current = true;
    setShowBlankOverlay(false);
    const settledRoute = parsePlayRoute(window.location);
    if (settledRoute?.bootMode === "map-first" && settledRoute.resumeScene) {
      navigate(buildPlayHref({ ...settledRoute, bootMode: "direct", resumeScene: null }), { replace: true });
    }
    markGameEntryMilestone("overlay-ready");
    markGameEntryMilestone("overlay-dismissed");
    markGameEntryMilestone("world-interactive");
    markWorldInteractive();
  }, [navigate, setShowBlankOverlay, snapshot.phase]);

  return null;
};
