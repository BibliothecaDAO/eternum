import { pageNavigation } from "@/utils/page-navigation";
import { Suspense, useLayoutEffect } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import { loadGameRouteForPlayEntry } from "./game-entry-preload";
import { resolveEntryContextFromEntryRoute } from "./game-entry/context";
import { usePlayRouteReadinessStore } from "./game-entry/play-route-readiness-store";
import { markSceneRequested } from "./game-entry/scene-request";
import { GameplayAccountSync } from "./hooks/context/gameplay-account-sync";
import { useUIStore } from "./hooks/store/use-ui-store";
import { BootAddress } from "./play/navigation/boot-address";
import { normalizePlayBootLocation } from "./play/navigation/play-route-boot-normalization";
import { LocalNotificationLifecycle } from "./pwa/local-notification-lifecycle";
import { InGameShopCheckoutHost } from "./launcher/shop/pay/in-game-checkout";
import { PlayRouteDoorway } from "./ui/features/game-entry/doorway/play-route-doorway";
import { GameEntryModal } from "./ui/features/game-entry/game-entry-modal";
import { useBootDocumentState } from "./ui/modules/boot-loader";
import { resolveSpectateIntent } from "./utils/spectator-session";

const LazyGameRoute = lazyComponent(loadGameRouteForPlayEntry, "default");

/** Everything under `/g/:chain/:game`: the entry into a game, then its scenes. */
export const GameClientApp = () => {
  return (
    <GameplayAccountSync>
      <LocalNotificationLifecycle />
      <Routes>
        <Route index element={<GameEntryRoute />} />
        <Route path=":scene" element={<GameRouteShell />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </GameplayAccountSync>
  );
};

/** The doorway: settle or wait until the game is ready, then hand off to its scene. */
const GameEntryRoute = () => {
  const location = useLocation();
  const entryContext = resolveEntryContextFromEntryRoute(location);
  useBootDocumentState("app-ready");

  if (!entryContext) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-screen">
      <GameEntryModal
        isOpen
        game={{ chainId: entryContext.chainId, gameId: entryContext.gameId }}
        isSpectateMode={entryContext.intent === "spectate"}
        autoSettleEnabled={entryContext.autoSettle}
        entryIntent={entryContext.intent === "settle" ? "settle" : "play"}
      />
    </div>
  );
};

const GameRouteShell = () => {
  const location = useLocation();
  useLayoutEffect(markSceneRequested, []);
  const showBlankOverlay = useUIStore((state) => state.showBlankOverlay);
  // A realm opened without the map (the map could not be drawn) is a hand-off too: it is not sent back to the map.
  const worldmapReady = usePlayRouteReadinessStore((state) => state.worldmapReady || state.mapSkipped);

  const normalizedBootHref = showBlankOverlay ? normalizePlayBootLocation(location, { worldmapReady }) : null;
  if (normalizedBootHref) {
    return <BootAddress to={normalizedBootHref} />;
  }

  return (
    // While the game's code arrives, the same doorway stands at the map step: one loading screen from entry to play.
    <Suspense
      fallback={
        <PlayRouteDoorway
          phase="select_world"
          audience={resolveSpectateIntent(location) ? "spectator" : "player"}
          accountError={null}
          ended={false}
          refused={undefined}
          retry={() => pageNavigation.reload()}
          currentTaskLabel=""
        />
      }
    >
      <LazyGameRoute />
      <InGameShopCheckoutHost />
    </Suspense>
  );
};
