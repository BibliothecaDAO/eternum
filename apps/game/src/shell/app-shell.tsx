import { lazy, Suspense, useEffect } from "react";
import { Outlet } from "react-router-dom";

import { resetLoadingProgress } from "@/game-entry/loading-progress";
import { useIdentitySession } from "@/hooks/context/identity-session";

import { useRaceSceneHeld } from "@/ui/features/frontier/aspect/race-scene";
import { useBootDocumentState } from "@/ui/modules/boot-loader";
import { useOutsidePlaySession } from "@/utils/spectator-session";

import { AppMusic } from "./app-music";
import { AppChatConnection } from "./chat/app-chat";
import { StarknetBunkerReveal } from "./cosmetics/starknet-bunker-reveal";
import { SeasonRewardProvider } from "./value/season-reward-popup";
import { useClaimCarriedShareCode } from "./share/own-shares";

/**
 * Every screen outside a game, in the player app's one visual system. Each page composes itself with PageFrame; this
 * route marks the app ready, holds the type, plays the app's music when it is on and runs the signed-in player's
 * account sync. It carries no three.js and no game asset; a game loads only under
 * `/g/:chain/:game`.
 */
export const AppShell = () => {
  useBootDocumentState("app-ready");
  useRaceSceneHeld();
  useEffect(() => {
    resetLoadingProgress();
  }, []);
  // Back from a spectated game, the signed-in player is no spectator here.
  useOutsidePlaySession();
  useClaimCarriedShareCode();
  const { status } = useIdentitySession();
  const signedIn = status === "signed-in";
  return (
    <SeasonRewardProvider>
      <Outlet />
      <AppMusic />
      {signedIn && (
        <Suspense fallback={null}>
          <AccountRuntime />
        </Suspense>
      )}
      {/* The app's one chat connection: its pane, its page and a lobby's chat read it. */}
      {signedIn && <AppChatConnection />}
      {signedIn && <StarknetBunkerReveal clear />}
    </SeasonRewardProvider>
  );
};

/** The gameplay account syncs for a signed-in player on either layout; an anonymous visit never downloads it. */
const AccountRuntime = lazy(() => import("./account-runtime"));
