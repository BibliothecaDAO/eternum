import { pageNavigation } from "@/utils/page-navigation";
import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";

import type { PlayRouteBootPhase } from "@/game-entry/play-route-boot";
import { getCurrentPlayRouteBootToken, usePlayRouteReadinessStore } from "@/game-entry/play-route-readiness-store";
import { useAccountAddress, useAccountStore } from "@/hooks/store/use-account-store";
import { useShortcutStore } from "@/hooks/store/use-shortcut-store";
import { useGameEntry } from "@/hooks/use-game-entry";
import { parsePlayRoute } from "@/play/navigation/play-route";
import type { DirectoryGame } from "@/shell/herald";
import { resultsHref } from "@/shell/season-tab/results-link";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import { beginOpeningView, openingViewShare, subscribeModelPreparation } from "@/three/model-preparation";
import { BootDebugPanel } from "@/ui/debug/boot-debug-panel";

import { seasonRealm } from "@/shell/season-pick";
import { useWallClockSeconds } from "@/shell/use-now";
import { GateHold } from "@/launcher/gate/gate-hold";
import { entryOpensAt, entryTime } from "../game-entry-phase";
import { toPaddedFeltAddress } from "../player-felt";
import { type DoorwayAudience, doorwayView, type GameRefusal } from "./doorway-view";
import { useEntryStalled } from "./entry-stall";

const useGameKeysOff = () =>
  useLayoutEffect(() => {
    const { setEnabled } = useShortcutStore.getState();
    setEnabled(false);
    return () => setEnabled(true);
  }, []);

export const PlayRouteDoorway = ({
  phase,
  audience,
  accountError,
  ended,
  refused,
  retry,
  currentTaskLabel,
}: {
  phase: PlayRouteBootPhase;
  audience: DoorwayAudience;
  accountError: string | null;
  ended: boolean;
  refused: GameRefusal | undefined;
  retry: () => void;
  currentTaskLabel: string;
}) => {
  useGameKeysOff();
  useLayoutEffect(beginOpeningView, []);
  const location = useLocation();
  const route = parsePlayRoute(location);
  const requestSignIn = useRequestSignIn();
  const entry = useRouteGame(route);
  const now = useWallClockSeconds();
  const realmCanOpen = useOwnsRealm(audience, entry);
  const failedScene = usePlayRouteReadinessStore((state) => state.sceneFailure?.scene ?? null);
  const viewShare = useSyncExternalStore(subscribeModelPreparation, openingViewShare);
  const stalled = useEntryStalled(`${phase}:${Math.floor(viewShare * 100)}`);
  const view = doorwayView({
    source: "boot",
    phase,
    audience,
    accountError,
    failedScene,
    realmCanOpen,
    ended,
    refused,
    waiting: entry !== null && !ended && entryTime(entry, now) === "before",
    viewShare,
    stalled,
  });
  return (
    <>
      <GateHold
        view={view}
        opensAt={entry && entryOpensAt(entry.mode, entry.clock)}
        retry={phase === "error" ? retry : () => pageNavigation.reload()}
        openRealm={openRealmWithoutMap}
        signIn={() => requestSignIn()}
        results={route ? resultsHref(route) : null}
      />
      <BootDebugPanel currentTaskLabel={currentTaskLabel} />
    </>
  );
};

const openRealmWithoutMap = () =>
  usePlayRouteReadinessStore.getState().openRealmWithoutMap(getCurrentPlayRouteBootToken());

const useRouteGame = (route: ReturnType<typeof parsePlayRoute>) => {
  const address = useAccountStore((state) => state.account?.address ?? null);
  const player = useMemo(() => toPaddedFeltAddress(address), [address]);
  return (
    useGameEntry(route ?? { chainId: "", gameId: 0 }, { enabled: route !== null, player, refetchIntervalMs: 0 }).data ??
    null
  );
};

const useOwnsRealm = (audience: DoorwayAudience, entry: Pick<DirectoryGame, "mode" | "player_state"> | null) => {
  const viewer = useAccountAddress();
  return audience !== "spectator" && viewer !== null && entry !== null && seasonRealm(entry) !== null;
};
