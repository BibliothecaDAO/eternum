import { Suspense, type ReactNode } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";

import "./index.css";
// The HUD sheet's classes, read by its elements and by the few app-wide surfaces drawn in its look (the tooltip).
import "./ui/design-system/kit/hud-sheet.css";
import { PwaUpdateRuntime } from "./pwa/pwa-update-prompt";
import { MatchGate } from "./launcher/gate/match-gate";
import { LinkPlace } from "./launcher/invite/link-place";
import { PlacePage } from "./launcher/place-page";
import { isPlaceAddress } from "./launcher/places-route";
import { AddressedWindow } from "./launcher/windows/addressed-window";
import { AboutOverPlaces } from "./launcher/windows/about-window";
import { LauncherChat } from "./launcher/windows/launcher-chat";
import { InstallCard } from "./launcher/windows/install-card";
import { WalletAlert } from "./launcher/windows/wallet-alert";
import { useInboxClosedOffPlaces } from "./launcher/windows/inbox-open";
import { usePageBeneath } from "./launcher/windows/page-beneath";
import { SceneRoute } from "./scene-route";
import { PwaInstallRuntime } from "./pwa/pwa-install-control";
import { appQueryClient } from "./runtime/query-client";
import { AppShell } from "./shell/app-shell";
import { IS_DEV_ENVIRONMENT } from "./shell/frame/environment";
import { LostPage } from "./launcher/windows/lost-page";
import { SettingsRedirect } from "./shell/profile/settings-redirect";
import { PROFILE_PATH } from "./shell/profile/settings-route";
import { SHELL_ROUTE_PATHS } from "./shell/shell-routes";
import { FRAGMENTS_PATH } from "./shell/shop/fragments-route";
import { ResultsPage } from "./launcher/results-page";
import { FirstFrame } from "./shell/first-frame";
import { ConnectFlow } from "./shell/sign-in/connect-flow";
import { LAB_GAME_ROUTE } from "./lab/game/lab-shard";

const LabApp = lazyComponent(() => import("./lab/lab-app"), "LabApp");
const LabGameRoute = lazyComponent(() => import("./lab/game/lab-game-route"), "LabGameRoute");
// Reading matter loads on demand, so the cold path carries no post or legal text.
const PreregistrationRulesPage = lazyComponent(() => import("./shell/legal"), "PreregistrationRulesPage");
const TermsPage = lazyComponent(() => import("./shell/legal"), "TermsPage");
const PrivacyPage = lazyComponent(() => import("./shell/legal"), "PrivacyPage");
const AccountDeletionPage = lazyComponent(() => import("./shell/legal"), "AccountDeletionPage");
const CreditsPage = lazyComponent(() => import("./shell/legal"), "CreditsPage");
const GameClientApp = lazyComponent(() => import("./game-client-app"), "GameClientApp");

const AppFallback = FirstFrame;

export const RETIRED_REDIRECTS = [
  ["/blitz", "/"],
  ["/blitz/build-orders", "/"],
  ["/frontier", "/"],
  ["/eternum", "/"],
  ["/dominion", "/"],
  ["/sign-in", "/"],
  ["/shop/fragments", FRAGMENTS_PATH],
] as const;

export const RetiredRedirect = ({ to }: { to: string }) => {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: to, search, hash }} replace />;
};

const MatchRoute = ({ children }: { children: ReactNode }) => (
  <>
    <MatchGate />
    <SceneRoute fallback={<AppFallback />}>{children}</SceneRoute>
  </>
);

const LazyRoute = ({ children }: { children: ReactNode }) => <Suspense fallback={<AppFallback />}>{children}</Suspense>;

export const appRoutes = (
  <>
    <Route element={<AppShell />}>
      <Route index element={<PlacePage name="home" />} />
      <Route path={SHELL_ROUTE_PATHS.islands.slice(1)} element={<PlacePage name="islands" />} />
      <Route path={SHELL_ROUTE_PATHS["next-season"].slice(1)} element={<PlacePage name="before" />} />
      {RETIRED_REDIRECTS.map(([path, to]) => (
        <Route key={path} path={path.slice(1)} element={<RetiredRedirect to={to} />} />
      ))}
      <Route path={SHELL_ROUTE_PATHS["shared-link"].slice(1)} element={<LinkPlace />} />
      <Route path={SHELL_ROUTE_PATHS.season.slice(1)} element={<PlacePage name="season" />} />
      <Route path={SHELL_ROUTE_PATHS.results.slice(1)} element={<ResultsPage />} />
      <Route path={SHELL_ROUTE_PATHS.profile.slice(1)} element={<PlacePage name="hall" />} />
      <Route path={`${PROFILE_PATH.slice(1)}/settings`} element={<SettingsRedirect />} />
      <Route path={SHELL_ROUTE_PATHS.cosmetics.slice(1)} element={<PlacePage name="skins" />} />
      <Route path={SHELL_ROUTE_PATHS.referrals.slice(1)} element={<PlacePage name="hall" />} />
      <Route path={SHELL_ROUTE_PATHS.shop.slice(1)} element={<PlacePage name="shop" />} />
      <Route path={SHELL_ROUTE_PATHS.player.slice(1)} element={<PlacePage name="hall" />} />
      <Route
        path={SHELL_ROUTE_PATHS["preregistration-rules"].slice(1)}
        element={
          <LazyRoute>
            <PreregistrationRulesPage />
          </LazyRoute>
        }
      />
      <Route
        path={SHELL_ROUTE_PATHS.terms.slice(1)}
        element={
          <LazyRoute>
            <TermsPage />
          </LazyRoute>
        }
      />
      <Route
        path={SHELL_ROUTE_PATHS.privacy.slice(1)}
        element={
          <LazyRoute>
            <PrivacyPage />
          </LazyRoute>
        }
      />
      <Route
        path={SHELL_ROUTE_PATHS["account-delete"].slice(1)}
        element={
          <LazyRoute>
            <AccountDeletionPage />
          </LazyRoute>
        }
      />
      <Route
        path={SHELL_ROUTE_PATHS.credits.slice(1)}
        element={
          <LazyRoute>
            <CreditsPage />
          </LazyRoute>
        }
      />
      <Route path="*" element={<LostPage />} />
    </Route>
    <Route
      path="/g/:chain/:game/*"
      element={
        <MatchRoute>
          <GameClientApp />
        </MatchRoute>
      }
    />
    {IS_DEV_ENVIRONMENT && (
      <Route
        path="/lab/*"
        element={
          <LazyRoute>
            <LabApp />
          </LazyRoute>
        }
      />
    )}
    {IS_DEV_ENVIRONMENT && (
      <Route
        path={LAB_GAME_ROUTE}
        element={
          <MatchRoute>
            <LabGameRoute />
          </MatchRoute>
        }
      />
    )}
  </>
);

/**
 * One app: the shell (home, play, results, account) is the cold path and carries no game module; a game, with the
 * 3D client and its mode's screens, loads only under `/g/:chain/:game`.
 */
export type AppShellModalKind = "sign-in";

const AppPages = () => <Routes location={usePageBeneath()}>{appRoutes}</Routes>;

const OverPlaces = () => {
  const isPlace = isPlaceAddress(usePageBeneath().pathname);
  useInboxClosedOffPlaces(isPlace);
  return (
    isPlace && (
      <>
        <LauncherChat />
        <AboutOverPlaces />
      </>
    )
  );
};

function App() {
  useKeyboardInset();
  return (
    <BrowserRouter>
      <QueryClientProvider client={appQueryClient}>
        <PwaUpdateRuntime />
        <PwaInstallRuntime />
        <AppPages />
        <OverPlaces />
        <AddressedWindow />
        <WalletAlert />
        <InstallCard />
        <ConnectFlow />
      </QueryClientProvider>
    </BrowserRouter>
  );
}

export default App;
