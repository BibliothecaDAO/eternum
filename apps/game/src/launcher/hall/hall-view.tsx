import { CHAT_PATH } from "@bibliothecadao/notifications";
import type { Partner } from "@realms-world/identity";
import { useEffect, useState } from "react";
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
import type { PlaceScreen } from "@/three/launcher/place";
import type { UiNode } from "@/three/ui/ui-node";
import { loadingRows } from "@/three/ui/ui-kit";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useMute } from "@/ui/features/social/realtime-chat/hooks/use-mute";
import { words } from "@/ui/design-system/kit/words";

import { CodeWindow } from "../codes/code-window";
import { placeFrame } from "../place-frame";
import { ISLANDS_PATH } from "../places-route";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { LostCard } from "../windows/lost-card";
import { serviceFailure, useReportedFailure } from "../windows/service-failure";
import {
  guestHall,
  type HallLinks,
  hallPanel,
  type HallPage,
  hallScreen,
  type HallTabs,
  hallStranger,
} from "./hall-screen";
import { HALL_TAB_PATH, type HallTab, hallTabAt } from "./hall-tabs";
import { PrizeWalletWindow } from "../windows/prize-wallet-window";
import { WalletBackupWindow } from "../windows/wallet-backup-window";
import { WalletSendWindow } from "../windows/wallet-send-window";
import { RealmsWindow } from "./realms-window";
import { useHallFriends } from "./use-hall-friends";
import { useHallInvite } from "./use-hall-invite";
import { type HallVisitor, useHallVisitor } from "./use-hall-visitor";
import { useHallWallet } from "./use-hall-wallet";
import { useHallWins } from "./use-hall-wins";
import { useHallPlayer, useHeldRealmsView } from "./use-hall-you";

const OWN_TABS: readonly HallTab[] = ["you", "wins", "wallet", "friends"];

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
  useHallFrame((size) =>
    visitor.state === "loading"
      ? hallPanel([loadingRows(words.homeStep.loading, 4)], "loading", size)
      : hallStranger(visitor, size),
  );
  return null;
};

type HallWindow =
  | { kind: "code" }
  | { kind: "send" }
  | { kind: "backup" }
  | { kind: "prize-wallet" }
  | { kind: "realms" }
  | { kind: "partner"; partner: Partner };

const PlayerHall = ({ account, owner }: { account: string; owner: string }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [opened, openWindow] = useState<HallWindow | null>(null);
  const player = useHallPlayer(account, true, useOwnSeasonStanding(account));
  const realms = useHeldRealmsView();
  const wins = useHallWins(account, true);
  const wallet = useHallWallet(owner);
  const friends = useHallFriends(owner);
  const { privyAppId } = usePartners(owner);
  const { wallet: ownWallet } = useDefaultWallet();
  useReturnOnceLinked();
  const tab = hallTabAt(location);
  const invite = useHallInvite(tab === "friends");
  const pages: Record<HallTab, HallPage> = {
    you: { tab: "you", player, realms },
    wins: { tab: "wins", wins, own: true },
    wallet: { tab: "wallet", wallet },
    friends: { tab: "friends", friends, invite },
  };
  const tabs: HallTabs = {
    shown: OWN_TABS,
    online: friends.online,
    prizeWaits: wallet.reward?.status === "waiting",
    choose: (next) => navigate(HALL_TAB_PATH[next], { replace: true }),
  };
  const links: HallLinks = {
    open: (path) => navigate(path),
    showRealms: () => openWindow({ kind: "realms" }),
    askCode: () => openWindow({ kind: "code" }),
    createRealm: () => navigate(ISLANDS_PATH),
    check: (partner) => openWindow({ kind: "partner", partner }),
    linkWallet: () => openWindow({ kind: "prize-wallet" }),
    changeBackup: () => openWindow({ kind: "backup" }),
    sendLords: ownWallet ? () => openWindow({ kind: "send" }) : null,
  };
  useHallFrame((size) => hallScreen(pages[tab], tabs, links, size));
  const close = () => openWindow(null);
  if (opened?.kind === "send") return <WalletSendWindow onClose={close} />;
  if (opened?.kind === "backup") return <WalletBackupWindow privyAppId={privyAppId} onClose={close} />;
  if (opened?.kind === "prize-wallet") return <PrizeWalletWindow onClose={close} />;
  if (opened?.kind === "code") return <CodeWindow owner={owner} onClose={close} />;
  if (opened?.kind === "realms" && realms.state === "held")
    return <RealmsWindow realms={realms.realms} onClose={close} />;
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
  useHallFrame((size) =>
    hallPanel([retry ? serviceFailure("identity", retry) : loadingRows(words.nameWaiting, 4)], "unread", size),
  );
  return null;
};

const FIRST_PAGE = "default";

interface OtherHallProps {
  account: string;
  realmsId: string;
  opened: DirectoryGame | null;
}

const OtherHall = ({ account, realmsId, opened }: OtherHallProps) => {
  const navigate = useNavigate();
  const identity = useIdentitySession();
  const player = useHallPlayer(account, false, useSeasonStanding(account, false, opened));
  const wins = useHallWins(account, false);
  const { openConversation } = useRealtimeChatActions();
  const { muted, toggle } = useMute(realmsId);
  const { key } = useLocation();
  const back = key === FIRST_PAGE ? undefined : () => navigate(-1);
  const nothing = () => {};
  const links: HallLinks = {
    open: (path) => navigate(path),
    showRealms: nothing,
    askCode: nothing,
    createRealm: nothing,
    check: nothing,
    linkWallet: null,
    sendLords: null,
    changeBackup: nothing,
  };
  const message = () => {
    openConversation(realmsId);
    navigate(CHAT_PATH);
  };
  const canWrite = identity.status === "signed-in" && identity.session.user.realmsId !== realmsId;
  useHallFrame(
    (size) => guestHall(player, wins, links, canWrite ? { message, mute: toggle, muted } : null, size),
    back,
  );
  return null;
};

const useHallFrame = (body: (screen: PlaceScreen) => UiNode, back?: () => void): void => {
  const navigate = useNavigate();
  const purse = usePurse();
  usePlaceView((screen) =>
    placeFrame({ title: words.hall.title, purse, open: (path) => navigate(path), back, body: body(screen) }, screen),
  );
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
