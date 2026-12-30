import type { Partner } from "@realms-world/identity";
import { useCallback, useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";

import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { COSMETICS_HASH, COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { type DirectoryGame, useRealmsAccount } from "@/shell/herald";
import { PartnerCheckFlow, usePartners } from "@/shell/partners/partner-check";
import { realmsIdOfPlayerKey, seasonOfPlayerPage } from "@/shell/profile/player-route";
import { useOwnSeasonStanding, useSeasonStanding } from "@/shell/profile/season-standing";
import { useFinishedGame } from "@/shell/season-tab/finished-game";
import { nextOf } from "@/shell/return-path";
import type { HallThing } from "@/three/launcher/hall-stands";
import type { PlaceScreen } from "@/three/launcher/place";
import type { UiBox } from "@/three/ui/ui-node";
import { useSeenOnceLeft } from "@/ui/features/frontier/achievements/new-steps";
import { useMute } from "@/ui/features/social/realtime-chat/hooks/use-mute";

import { CodeWindow } from "../codes/code-window";
import { usePlaceDoors } from "../use-place-doors";
import { useBuiltPlace, useHasLanded } from "../standing";
import { usePlaceView } from "../use-place-view";
import { usePressedThings } from "../use-pressed-things";
import { GAMES_PATH, HOME_PATH } from "../places-route";
import { usePurse } from "../use-purse";
import { useChatWith } from "../windows/launcher-chat";
import { LostCard } from "../windows/lost-card";
import { useReportedFailure } from "../windows/service-failure";
import {
  guestHall,
  type HallFold,
  type HallLinks,
  type HallPage,
  hallScreen,
  type HallTabs,
  hallStranger,
  recordRead,
  unreadGuestHall,
} from "./hall-screen";
import { type HallFrame, loadingGuestHall, loadingHall } from "./hall-place";
import { freshLines } from "./hall-record";
import { HALL_TAB_PATH, HALL_THINGS, type HallTab, hallTabAt, trophyAt, trophyPath } from "./hall-tabs";
import { useStandingHall } from "./use-standing-hall";
import { PrizeWalletWindow } from "../windows/prize-wallet-window";
import { WalletBackupWindow } from "../windows/wallet-backup-window";
import { WalletSendWindow } from "../windows/wallet-send-window";
import { useHallFriends } from "./use-hall-friends";
import { useHallInvite } from "./use-hall-invite";
import { useHallPanes } from "./use-hall-panes";
import { useOtherHallRecord, useOwnHallRecord } from "./use-hall-record";
import { type HallVisitor, useHallVisitor } from "./use-hall-visitor";
import { useHallWallet } from "./use-hall-wallet";
import { useHallWins } from "./use-hall-wins";
import { useHallPlayer, useHeldRealmsView } from "./use-hall-you";

const OWN_TABS: readonly HallTab[] = ["achievements", "you", "wins", "wallet", "friends"];

export const HallView = () => {
  const { player } = useParams();
  const { hash } = useLocation();
  if (hash === COSMETICS_HASH) return <Navigate to={COSMETICS_PATH} replace />;
  return player === undefined ? <OwnHall /> : <NamedHall playerKey={player} />;
};

const OwnHall = () => {
  const visitor = useHallVisitor();
  if (visitor.state !== "player") return <WaitingHall visitor={visitor} />;
  return <PlayerHall account={visitor.account} owner={visitor.owner} />;
};

const WaitingHall = ({ visitor }: { visitor: Exclude<HallVisitor, { state: "player" }> }) => {
  useStandingHall(null, null, null);
  useHallView((frame, screen) =>
    visitor.state === "loading" ? loadingHall(frame, screen) : hallStranger(visitor, frame, screen),
  );
  return null;
};

type HallWindow =
  | { kind: "code" }
  | { kind: "send" }
  | { kind: "backup" }
  | { kind: "prize-wallet" }
  | { kind: "partner"; partner: Partner };

const trophyWays = (choose: (trophy: HallThing) => void) =>
  Object.fromEntries(HALL_THINGS.map((trophy) => [trophy, () => choose(trophy)]));

const PlayerHall = ({ account, owner }: { account: string; owner: string }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [opened, openWindow] = useState<HallWindow | null>(null);
  const [fold, setFold] = useState<HallFold | null>(null);
  const player = useHallPlayer(account, true, useOwnSeasonStanding(account));
  const realms = useHeldRealmsView();
  const wins = useHallWins(account, owner);
  const wallet = useHallWallet(owner);
  const friends = useHallFriends();
  const { privyAppId } = usePartners(owner);
  const { wallet: ownWallet } = useDefaultWallet();
  useReturnOnceLinked();
  const tab = hallTabAt(location);
  const chosen = trophyAt(location);
  const invite = useHallInvite(tab === "friends");
  const record = useOwnHallRecord(account, owner);
  const won = recordRead(record);
  const signs = useStandingHall(won, player.aspect, tab === "achievements" ? chosen : "panel");
  const trophyRead = won?.trophies.find(({ place }) => tab === "achievements" && place === chosen);
  useSeenOnceLeft(trophyRead?.place ?? null, trophyRead ? freshLines(trophyRead) : []);
  const paneOpen = tab !== "achievements" || chosen !== null;
  const { open, close: closePane } = useHallPanes(paneOpen);
  const chooseTrophy = useCallback(
    (trophy: HallThing) => (trophy === chosen ? closePane() : open(trophyPath(trophy))),
    [open, chosen, closePane],
  );
  usePressedThings(
    useBuiltPlace("hall"),
    trophyWays(chooseTrophy),
    undefined,
    paneOpen ? closePane : () => navigate(HOME_PATH),
  );
  const pages: Record<HallTab, HallPage> = {
    achievements: {
      tab: "achievements",
      record,
      chosen,
      signs: signs && { at: signs, choose: chooseTrophy },
    },
    you: { tab: "you", player, realms },
    wins: { tab: "wins", wins, own: true },
    wallet: { tab: "wallet", wallet },
    friends: { tab: "friends", friends, invite },
  };
  const tabs: HallTabs = {
    shown: OWN_TABS,
    fresh: (won?.trophies ?? []).reduce((count, { fresh }) => count + fresh.length, 0),
    lordsWaiting: wallet.reward?.status === "waiting" ? wallet.reward.lords : null,
    choose: (next) => (next === "achievements" || next === tab ? closePane() : open(HALL_TAB_PATH[next])),
  };
  const links: HallLinks = {
    open: (path) => navigate(path),
    folds: { open: fold, toggle: (next) => setFold((held) => (held === next ? null : next)) },
    askCode: () => openWindow({ kind: "code" }),
    createRealm: () => navigate(GAMES_PATH),
    check: (partner) => openWindow({ kind: "partner", partner }),
    linkWallet: () => openWindow({ kind: "prize-wallet" }),
    changeBackup: () => openWindow({ kind: "backup" }),
    sendLords: ownWallet ? () => openWindow({ kind: "send" }) : null,
  };
  useHallView((frame, screen) => hallScreen(pages[tab], tabs, links, frame, screen));
  const close = () => openWindow(null);
  if (opened?.kind === "send") return <WalletSendWindow onClose={close} />;
  if (opened?.kind === "backup") return <WalletBackupWindow privyAppId={privyAppId} onClose={close} />;
  if (opened?.kind === "prize-wallet") return <PrizeWalletWindow onClose={close} />;
  if (opened?.kind === "code") return <CodeWindow owner={owner} onClose={close} />;
  if (opened?.kind === "partner")
    return <PartnerCheckFlow partner={opened.partner} privyAppId={privyAppId} opening="connecting" onClose={close} />;
  return null;
};

const NamedHall = ({ playerKey }: { playerKey: string }) => {
  const realmsId = realmsIdOfPlayerKey(playerKey);
  if (realmsId === null) return <LostCard />;
  return <ReadHall realmsId={realmsId} />;
};

const useSeasonItWasOpenedFrom = (): DirectoryGame | null | undefined => {
  const season = seasonOfPlayerPage(useLocation().search);
  const game = useFinishedGame(season);
  return season === null ? null : game;
};

const ReadHall = ({ realmsId }: { realmsId: string }) => {
  const { data: account, isError, error, refetch } = useRealmsAccount(realmsId);
  const opened = useSeasonItWasOpenedFrom();
  useReportedFailure("identity", error);
  if (account && !isError && opened !== undefined)
    return <OtherHall key={account} account={account} realmsId={realmsId} opened={opened} />;
  return <UnreadHall retry={isError ? () => void refetch() : null} />;
};

const UnreadHall = ({ retry }: { retry: (() => void) | null }) => {
  useStandingHall(null, null, "panel");
  useHallView((frame, screen) => (retry ? unreadGuestHall(retry, frame, screen) : loadingGuestHall(frame, screen)));
  return null;
};

interface OtherHallProps {
  account: string;
  realmsId: string;
  opened: DirectoryGame | null;
}

const OtherHall = ({ account, realmsId, opened }: OtherHallProps) => {
  const navigate = useNavigate();
  const identity = useIdentitySession();
  const player = useHallPlayer(account, false, useSeasonStanding(account, false, opened));
  useStandingHall(recordRead(useOtherHallRecord(account)), player.aspect, "panel");
  const wins = useHallWins(account, null);
  const chatWith = useChatWith();
  const { muted, toggle } = useMute(realmsId);
  const nothing = () => {};
  const links: HallLinks = {
    open: (path) => navigate(path),
    folds: { open: null, toggle: nothing },
    askCode: nothing,
    createRealm: nothing,
    check: nothing,
    linkWallet: null,
    sendLords: null,
    changeBackup: nothing,
  };
  const message = () => chatWith(realmsId);
  const canWrite = identity.status === "signed-in" && identity.session.user.realmsId !== realmsId;
  const guest = canWrite ? { message, mute: toggle, muted } : null;
  useHallView((frame, screen) => guestHall(player, wins, links, guest, frame, screen));
  return null;
};

const useHallView = (draw: (frame: HallFrame, screen: PlaceScreen) => UiBox): void => {
  const ways = usePlaceDoors();
  const purse = usePurse();
  const hasLanded = useHasLanded();
  usePlaceView((screen) => draw({ purse, ways, hasLanded }, screen));
};

const useReturnOnceLinked = (): void => {
  const navigate = useNavigate();
  const { search } = useLocation();
  const identity = useIdentitySession();
  const isLinked = identity.status === "signed-in" && payoutAddressOf(identity.session.user) !== null;
  const [linkedOnArrival] = useState(isLinked);
  const returnTo = nextOf(search);
  useEffect(() => {
    if (returnTo && isLinked && !linkedOnArrival) navigate(returnTo, { replace: true });
  }, [linkedOnArrival, navigate, isLinked, returnTo]);
};
