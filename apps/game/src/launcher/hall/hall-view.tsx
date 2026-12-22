import type { Partner } from "@realms-world/identity";
import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";

import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { COSMETICS_HASH, COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { openedFrom } from "@/shell/frame/opened-from";
import { useRealmsAccount } from "@/shell/herald";
import { NothingHere } from "@/shell/not-found";
import { PartnerCheckFlow, usePartners } from "@/shell/partners/partner-check";
import { realmsIdOfPlayerKey } from "@/shell/profile/player-route";
import { useOwnSeasonStanding, useSeasonStanding } from "@/shell/profile/profile-view";
import { nextOf } from "@/shell/return-path";
import type { PlaceScreen } from "@/three/launcher/place";
import type { UiNode } from "@/three/ui/ui-node";
import { loadingRows } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";

import { placeFrame } from "../place-frame";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { serviceFailure, useReportedFailure } from "../windows/service-failure";
import { SettingsWindow } from "../windows/settings-window";
import { PlaceWindows } from "../place-windows";
import { hallPanel, type HallPage, hallScreen, type HallTabs, hallStranger } from "./hall-screen";
import { HALL_TAB_PATH, type HallTab, hallTabAt, settingsPartAt } from "./hall-tabs";
import { InviteWindow } from "./invite-window";
import { PartnerWindow } from "./partner-window";
import { RealmsWindow } from "./realms-window";
import { useHallFriends } from "./use-hall-friends";
import { type HallVisitor, useHallVisitor } from "./use-hall-visitor";
import { useHallWallet } from "./use-hall-wallet";
import { useHallWins } from "./use-hall-wins";
import { useHallPlayer, useHeldRealmsView } from "./use-hall-you";

const OWN_TABS: readonly HallTab[] = ["you", "wins", "wallet", "friends"];
const OTHER_TABS: readonly HallTab[] = ["you", "wins"];

export const HallView = () => {
  const { player } = useParams();
  const { hash } = useLocation();
  if (hash === COSMETICS_HASH) return <Navigate to={COSMETICS_PATH} replace />;
  return <PlaceWindows>{player === undefined ? <OwnHall /> : <NamedHall playerKey={player} />}</PlaceWindows>;
};

const OwnHall = () => {
  const visitor = useHallVisitor();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const part = settingsPartAt(hash);
  return (
    <>
      {visitor.state === "player" ? (
        <PlayerHall account={visitor.account} owner={visitor.owner} />
      ) : (
        <WaitingHall visitor={visitor} />
      )}
      {part && <SettingsWindow key={part} opensAt={part} onClose={() => navigate(HALL_TAB_PATH.you)} />}
    </>
  );
};

const WaitingHall = ({ visitor }: { visitor: Exclude<HallVisitor, { state: "player" }> }) => {
  useHallFrame((size) =>
    visitor.state === "loading"
      ? hallPanel([loadingRows(words.homeStep.loading, 4)], "loading", size)
      : hallStranger(visitor, size),
  );
  return null;
};

type HallWindow = { kind: "invite" } | { kind: "realms" } | { kind: "partner"; partner: Partner };

const PlayerHall = ({ account, owner }: { account: string; owner: string }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [opened, openWindow] = useState<HallWindow | null>(null);
  const player = useHallPlayer(account, true, useOwnSeasonStanding(account));
  const realms = useHeldRealmsView();
  const wins = useHallWins(account);
  const wallet = useHallWallet(owner);
  const friends = useHallFriends();
  const { privyAppId } = usePartners(owner);
  useReturnOnceLinked();
  const tab = hallTabAt(location);
  const pages: Record<HallTab, HallPage> = {
    you: { tab: "you", player, realms },
    wins: { tab: "wins", wins, own: true },
    wallet: { tab: "wallet", wallet },
    friends: { tab: "friends", friends },
  };
  const tabs: HallTabs = {
    shown: OWN_TABS,
    online: friends.online,
    prizeWaits: wallet.reward?.status === "waiting",
    choose: (next) => navigate(HALL_TAB_PATH[next], { replace: true }),
  };
  const links = {
    open: (path: string) => navigate(path, { state: openedFrom(location) }),
    showRealms: () => openWindow({ kind: "realms" }),
    invite: () => openWindow({ kind: "invite" }),
    check: (partner: Partner) => openWindow({ kind: "partner", partner }),
    linkWallet: null,
    sendLords: null,
  };
  useHallFrame((size) => hallScreen(pages[tab], tabs, links, size));
  const close = () => openWindow(null);
  if (opened?.kind === "invite") return <InviteWindow owner={owner} onClose={close} />;
  if (opened?.kind === "realms" && realms.state === "held")
    return <RealmsWindow realms={realms.realms} onClose={close} />;
  if (opened?.kind === "partner")
    return (
      <PartnerCheckFlow
        Card={PartnerWindow}
        partner={opened.partner}
        privyAppId={privyAppId}
        opening="connecting"
        onClose={close}
      />
    );
  return null;
};

const NamedHall = ({ playerKey }: { playerKey: string }) => {
  const realmsId = realmsIdOfPlayerKey(playerKey);
  if (realmsId === null) return <NothingHere />;
  return <ReadHall realmsId={realmsId} />;
};

const ReadHall = ({ realmsId }: { realmsId: string }) => {
  const { data: account, isError, error, refetch } = useRealmsAccount(realmsId);
  useReportedFailure("identity", error);
  if (account && !isError) return <OtherHall key={account} account={account} />;
  return <UnreadHall retry={isError ? () => void refetch() : null} />;
};

const UnreadHall = ({ retry }: { retry: (() => void) | null }) => {
  useHallFrame((size) =>
    hallPanel([retry ? serviceFailure("identity", retry) : loadingRows(words.nameWaiting, 4)], "unread", size),
  );
  return null;
};

const OtherHall = ({ account }: { account: string }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [tab, choose] = useState<HallTab>("you");
  const player = useHallPlayer(account, false, useSeasonStanding(account, false));
  const wins = useHallWins(account);
  const page: HallPage = tab === "wins" ? { tab, wins, own: false } : { tab: "you", player, realms: null };
  const nothing = () => {};
  const links = {
    open: (path: string) => navigate(path, { state: openedFrom(location) }),
    showRealms: nothing,
    invite: nothing,
    check: nothing,
    linkWallet: null,
    sendLords: null,
  };
  useHallFrame((size) => hallScreen(page, { shown: OTHER_TABS, online: 0, prizeWaits: false, choose }, links, size));
  return null;
};

const useHallFrame = (body: (screen: PlaceScreen) => UiNode): void => {
  const navigate = useNavigate();
  const purse = usePurse();
  usePlaceView((screen) =>
    placeFrame({ title: words.hall.title, purse, open: (path) => navigate(path), body: body(screen) }, screen),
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
