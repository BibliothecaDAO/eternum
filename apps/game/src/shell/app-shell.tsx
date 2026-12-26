import { Suspense, useEffect } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import { Outlet, useLocation } from "react-router-dom";

import { resetLoadingProgress } from "@/game-entry/loading-progress";
import { useAccountsLeft, useIdentitySession } from "@/hooks/context/identity-session";
import { ConnectionNotice } from "@/launcher/connection-notice";
import { isPlaceAddress } from "@/launcher/places-route";
import { InboxOverPlaces } from "@/launcher/windows/inbox-window";
import { UpdateCard } from "@/launcher/windows/update-card";

import { useBootDocumentState } from "@/ui/modules/boot-loader";
import { useOutsidePlaySession } from "@/utils/spectator-session";

import { AppMusic } from "./app-music";
import { AppChatConnection } from "./chat/app-chat";
import { SeasonRewardProvider } from "./value/season-reward-provider";
import { useOpeningOwner } from "./standing-prompts";
import { useClaimCarriedShareCode } from "./share/own-shares";

/**
 * Every screen outside a game, in the player app's one visual system. Each page composes itself with PageFrame; this
 * route marks the app ready, holds the type, plays the app's music when it is on and runs the signed-in player's
 * account sync. It carries no three.js and no game asset; a game loads only under
 * `/g/:chain/:game`.
 */
export const AppShell = () => {
  const { pathname } = useLocation();
  useBootDocumentState(isPlaceAddress(pathname) ? null : "app-ready");
  useEffect(() => {
    resetLoadingProgress();
  }, []);
  // Back from a spectated game, the signed-in player is no spectator here.
  useOutsidePlaySession();
  useClaimCarriedShareCode();
  useOpeningOwner();
  const { status } = useIdentitySession();
  const signedIn = status === "signed-in";
  const accountsLeft = useAccountsLeft();
  return (
    <SeasonRewardProvider key={accountsLeft}>
      <Outlet />
      <ConnectionNotice />
      <UpdateCard />
      {isPlaceAddress(pathname) && <InboxOverPlaces />}
      <AppMusic />
      {signedIn && (
        <Suspense fallback={null}>
          <AccountRuntime />
        </Suspense>
      )}
      {/* The app's one chat connection: its pane, its page and a lobby's chat read it. */}
      {signedIn && <AppChatConnection />}
    </SeasonRewardProvider>
  );
};

/** The gameplay account syncs for a signed-in player on either layout; an anonymous visit never downloads it. */
const AccountRuntime = lazyComponent(() => import("./account-runtime"), "default");
