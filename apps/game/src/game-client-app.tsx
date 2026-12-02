import { pageNavigation } from "@/utils/page-navigation";
import { lazy, Suspense, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import { loadGameRouteForPlayEntry } from "./game-entry-preload";
import { resolveEntryContextFromEntryRoute } from "./game-entry/context";
import { usePlayRouteReadinessStore } from "./game-entry/play-route-readiness-store";
import { GameplayAccountSync } from "./hooks/context/gameplay-account-sync";
import { useUIStore } from "./hooks/store/use-ui-store";
import { normalizePlayBootLocation } from "./play/navigation/play-route-boot-normalization";
import { LocalNotificationLifecycle } from "./pwa/local-notification-lifecycle";
import { InGameShopCheckoutHost } from "./shell/shop/shop-checkout-drawer";
import { PlayRouteDoorway } from "./ui/features/game-entry/doorway/play-route-doorway";
import { GameEntryModal } from "./ui/features/game-entry/game-entry-modal";
import { useBootDocumentState } from "./ui/modules/boot-loader";
import { getRandomBackgroundImage } from "./ui/utils/utils";
import { resolveSpectateIntent } from "./utils/spectator-session";

const LazyGameRoute = lazy(loadGameRouteForPlayEntry);

/** Everything under `/g/:chain/:game`: the entry into a game, then its scenes. */
export const GameClientApp = () => {
  const [backgroundImage] = useState(() => getRandomBackgroundImage());

  return (
    <GameplayAccountSync>
      <LocalNotificationLifecycle />
      <Routes>
        <Route index element={<GameEntryRoute />} />
        <Route path=":scene" element={<GameRouteShell backgroundImage={backgroundImage} />} />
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
    <div className="min-h-screen bg-[#0c0a08]">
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

const GameRouteShell = ({ backgroundImage }: { backgroundImage: string }) => {
  const location = useLocation();
  const showBlankOverlay = useUIStore((state) => state.showBlankOverlay);
  // A realm opened without the map (the map could not be drawn) is a hand-off too: it is not sent back to the map.
  const worldmapReady = usePlayRouteReadinessStore((state) => state.worldmapReady || state.mapSkipped);

  const normalizedBootHref = showBlankOverlay ? normalizePlayBootLocation(location, { worldmapReady }) : null;
  if (normalizedBootHref) {
    return <Navigate to={normalizedBootHref} replace />;
  }

  return (
    // While the game's code arrives, the same doorway stands at the map step: one loading screen from entry to play.
    <Suspense
      fallback={
        <PlayRouteDoorway
          phase="select_world"
          audience={resolveSpectateIntent(location) ? "spectator" : "player"}
          setup={null}
          accountError={null}
          ended={false}
          refused={undefined}
          retry={() => pageNavigation.reload()}
          currentTaskLabel=""
        />
      }
    >
      <LazyGameRoute backgroundImage={backgroundImage} />
      <InGameShopCheckoutHost />
    </Suspense>
  );
};
