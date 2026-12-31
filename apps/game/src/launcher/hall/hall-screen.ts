import type { Partner } from "@realms-world/identity";
import { aspectName, formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";

import { MARKET } from "@/shell/community";
import { PARTNER_MARKS } from "@/shell/partners/partner-check";
import type { PurchaseRow } from "@/shell/profile/account-history-rows";
import { lordsTextOf } from "@/shell/value/ledger";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
import type { GreatHall } from "@/three/launcher/hall";
import type { HallThing } from "@/three/launcher/hall-stands";
import type { PlaceScreen } from "@/three/launcher/place";
import {
  button,
  chip,
  emptyState,
  figure,
  icon,
  listRow,
  loadingRows,
  name,
  notice,
  paneLine,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { aspectMeaning, orderMeaning } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { paintingSources } from "@/three/constants/paintings";
import { words } from "@/ui/design-system/kit/words";

import { realmPicture } from "../realm-picture";
import { giftRow } from "../codes/gift-row";
import { LORDS_PICTURE } from "@/three/constants/kit-pictures";
import { rankedPortrait, ROW_FACE } from "../ranked-portrait";
import { serviceFailure } from "../windows/service-failure";
import { guestHallPlace, type HallFrame, type HallPane, hallRowsWidth, ownHallPlace } from "./hall-place";
import type { HallRecord } from "./hall-record";
import type { HallTab } from "./hall-tabs";
import { seasonRows, trophyRows, trophySigns } from "./hall-trophies-screen";
import { inviteLines } from "./invite-lines";
import type { HallFriend, HallFriendsView } from "./use-hall-friends";
import type { HallInvite } from "./use-hall-invite";
import type { HallRecordView } from "./use-hall-record";
import type { HallVisitor } from "./use-hall-visitor";
import type { BackupRow, HallWalletView } from "./use-hall-wallet";
import type { HallWinsView } from "./use-hall-wins";
import type { HallPlayer, HeldRealm, HeldRealmsView } from "./use-hall-you";

const GAP = 10;
const FOOT_WIDTH = { wide: 240, code: 200 } as const;
const HEAD = {
  above: { none: 3, bronze: 3, silver: 3, gold: 3, violet: 21, legend: 39 },
  below: 20,
  portrait: { ring: 62, room: 122 },
  wings: 12,
  gap: 8,
  sign: 40,
  seal: 20,
  signsGap: 6,
  letters: { phone: 20, desktop: 23 },
} as const;
const ROW_ICON = 28;
const FRIEND_ROW_GAPS = 56;
const ORDER_ICON = 20;

const wholeTitle = (title: string | UiNode): UiNode =>
  typeof title === "string" ? text(title, TYPE.strong, TONE.ink, { lines: 2 }) : title;

const hallRow = ({ title, ...options }: Omit<Parameters<typeof listRow>[0], "bare" | "wraps">): UiBox =>
  listRow({ ...options, title: wholeTitle(title), bare: true, wraps: true });

export type HallFold = "realms" | "purchases";

export interface HallLinks {
  open: (path: string) => void;
  folds: { open: HallFold | null; toggle: (fold: HallFold) => void };
  linkWallet: (() => void) | null;
  sendLords: (() => void) | null;
  changeBackup: () => void;
  askCode: () => void;
  createRealm: () => void;
  check: (partner: Partner) => void;
}

export type HallPage =
  | {
      tab: "achievements";
      record: HallRecordView;
      chosen: HallThing | null;
      signs: TrophySigns | null;
    }
  | { tab: "you"; player: HallPlayer; realms: HeldRealmsView | null }
  | { tab: "wins"; wins: HallWinsView; own: boolean }
  | { tab: "wallet"; wallet: HallWalletView }
  | { tab: "friends"; friends: HallFriendsView; invite: HallInvite };

interface TrophySigns {
  at: GreatHall["spotsOf"];
  choose: (thing: HallThing) => void;
}

export interface HallTabs {
  shown: readonly HallTab[];
  choose: (tab: HallTab) => void;
  fresh: number;
  lordsWaiting: bigint | null;
}

export const hallScreen = (
  page: HallPage,
  tabsOf: HallTabs,
  links: HallLinks,
  frame: HallFrame,
  screen: PlaceScreen,
): UiBox =>
  ownHallPlace(
    {
      pane: paneOf(page, links, screen),
      signs:
        page.tab === "achievements" && page.signs
          ? (room) => trophySigns(recordRead(page.record), page.signs!.at, page.signs!.choose, screen, room)
          : undefined,
    },
    hallPlates(page.tab, tabsOf, screen.phone),
    frame,
    screen,
  );

export const recordRead = (view: HallRecordView): HallRecord | null => (view.state === "read" ? view.record : null);

const paneOf = (page: HallPage, links: HallLinks, screen: PlaceScreen): HallPane | null =>
  page.tab === "achievements" && page.chosen === null && page.record.state !== "failed"
    ? null
    : {
        shown: page.tab,
        title: words.hall.tabs[page.tab],
        rows: pageBody(page, links, screen),
        foot: pageAction(page, links),
      };

interface GuestLinks {
  message: () => void;
  mute: () => void;
  muted: boolean;
}

export const guestHall = (
  player: HallPlayer,
  wins: HallWinsView,
  links: HallLinks,
  guest: GuestLinks | null,
  frame: HallFrame,
  screen: PlaceScreen,
): UiBox =>
  guestHallPlace(
    {
      shown: "guest",
      rows: [...youBody(player, null, links, screen), ...winsBody(wins, false, links)],
      foot: guest && guestActions(guest),
    },
    frame,
    screen,
  );

const guestActions = ({ message, mute, muted }: GuestLinks): UiBox =>
  row(
    [
      !muted && button(words.chat.message, message, { iconUrl: courtIcon("chat"), grow: 1 }),
      button(muted ? words.chat.unmute : words.chat.mute, mute, { grow: 1 }),
    ],
    { gap: GAP, grow: 1 },
  );

export const unreadGuestHall = (retry: () => void, frame: HallFrame, screen: PlaceScreen): UiBox =>
  guestHallPlace({ shown: "unread", rows: [serviceFailure("identity", retry)] }, frame, screen);

export const hallStranger = (
  { line, verb, signIn, signOut }: Extract<HallVisitor, { state: "stranger" }>,
  frame: HallFrame,
  screen: PlaceScreen,
): UiBox =>
  ownHallPlace(
    {
      pane: {
        shown: "stranger",
        rows: [
          text(line ?? words.hall.signIn, TYPE.strong, TONE.ink, { element: { tag: "h2" } }),
          (line !== null || signOut !== null || !frame.ways.signIn) &&
            row(
              [
                button(verb, signIn, { iconUrl: courtIcon("person"), grow: 1 }),
                signOut && button(words.profile.signOut, signOut),
              ],
              { gap: GAP },
            ),
        ],
      },
    },
    null,
    frame,
    screen,
  );

const hallPlates = (chosen: HallTab, tabs: HallTabs, phone: boolean) => ({
  label: words.hall.tabsLabel,
  phone,
  chosen,
  choose: (key: string) => {
    const tab = tabs.shown.find((each) => each === key);
    if (tab) tabs.choose(tab);
  },
  choices: tabs.shown.map((key) => ({
    key,
    label: words.hall.tabs[key],
    badge: tabBadge(key, key === chosen, tabs),
  })),
});

const tabBadge = (tab: HallTab, isShown: boolean, { fresh, lordsWaiting }: HallTabs) => {
  if (tab === "achievements" && fresh > 0 && !isShown) return { word: String(fresh), label: words.achievements.fresh };
  if (tab === "wallet" && lordsWaiting !== null)
    return { word: "1", label: words.seasonReward.waiting(lordsTextOf(lordsWaiting)) };
  return undefined;
};

function pageBody(page: HallPage, links: HallLinks, screen: PlaceScreen): UiChildren {
  switch (page.tab) {
    case "achievements":
      return recordBody(page.record, page.chosen, screen.phone);
    case "you":
      return youBody(page.player, page.realms, links, screen);
    case "wins":
      return winsBody(page.wins, page.own, links);
    case "wallet":
      return walletBody(page.wallet, links, screen);
    case "friends":
      return friendsBody(page.friends, page.invite, screen);
  }
}

const recordBody = (view: HallRecordView, chosen: HallThing | null, phone: boolean): UiChildren => {
  if (view.state === "failed") return [serviceFailure("results", view.retry)];
  if (view.state === "reading") return [loadingRows(words.homeStep.loading)];
  if (chosen === "seasons") return seasonRows(view.record.seasons);
  const trophy = view.record.trophies.find(({ place }) => place === chosen);
  return trophy ? trophyRows(trophy, phone) : [];
};

const footButton = (standing: UiBox, width: number): UiBox => ({ ...standing, width });

function pageAction(page: HallPage, { askCode, sendLords, createRealm }: HallLinks): UiNode | null {
  if (page.tab === "friends") return footButton(button(words.sealCode.haveCode, askCode), FOOT_WIDTH.code);
  if (page.tab === "wallet" && page.wallet.hasWallet && sendLords)
    return footButton(button(words.hall.sendLords, sendLords), FOOT_WIDTH.wide);
  if (page.tab === "you" && page.player.realm === "none")
    return footButton(button(words.homeStep.found, createRealm), FOOT_WIDTH.wide);
  return null;
}

const seasonsRealm = ({ own }: HallPlayer): string => (own ? words.hall.thisSeason : words.hall.theirSeason);

const youBody = (
  player: HallPlayer,
  realms: HeldRealmsView | null,
  links: HallLinks,
  screen: PlaceScreen,
): UiChildren => [
  playerHead(player, screen),
  player.endedSeason !== null && text(player.endedSeason, TYPE.strong, TONE.gold, { align: "center" }),
  (player.place !== null || player.glory !== null) &&
    row(
      [
        player.place !== null && figure({ value: player.place, caption: words.hall.inTheRace, tint: "gold", grow: 1 }),
        player.glory !== null &&
          figure({ value: player.glory, caption: words.aspectPage.glory, tint: "gold", grow: 1 }),
      ],
      { gap: GAP, align: "stretch" },
    ),
  player.realm === "none"
    ? text(player.own ? words.season.noRealmYet : words.hall.noRealm, TYPE.strong, TONE.ink)
    : player.realm &&
      paneLine({
        key: "season-realm",
        lead: courtIcon("realm"),
        title: player.realm.name,
        detail: player.endedSeason === null ? seasonsRealm(player) : undefined,
      }),
  realms && realmsRow(realms, links),
  ...player.partners.map(({ partner, tag }) => ({
    ...paneLine({
      key: partner,
      lead: courtIcon(PARTNER_MARKS[partner]),
      title: words.partnerCheck.player,
      detail: tag ? words.partnerCheck.verified(shortAddress(tag.wallet)) : words.partnerCheck.line(partner),
      end: tag ? undefined : [button(words.partnerCheck.check, () => links.check(partner), { size: "small" })],
    }),
    element: { tag: "div" as const, attributes: { "data-partner-check": partner } },
  })),
];

const playerHead = (player: HallPlayer, screen: PlaceScreen): UiBox => {
  const { aspect, sealed, gloryRank } = player;
  const portrait = gloryRank ? HEAD.portrait : { ring: HEAD.portrait.ring, room: HEAD.portrait.ring };
  const written =
    hallRowsWidth(screen) -
    HEAD.wings -
    portrait.room -
    HEAD.gap -
    (aspect === null && !sealed ? 0 : HEAD.sign + HEAD.gap);
  return row(
    [
      rankedPortrait({ portraitUrl: player.portraitUrl, own: player.own, rank: gloryRank }, portrait),
      column(
        [
          !player.own &&
            row([headName(player, written, screen.phone)], {
              element: { tag: "h2", attributes: { "data-player-name": "" } },
            }),
          ...allegianceLines(player, screen.phone).map((line) =>
            text(line, player.own ? TYPE.strong : TYPE.label, player.own ? TONE.ink : TONE.muted),
          ),
          player.order && orderLine(player.order),
        ],
        { gap: 4, grow: 1 },
      ),
      column(
        [
          sealed && sealMark(),
          aspect !== null && spokenPicture(courtIcon(aspectMeaning(aspect)), HEAD.sign, aspectName(aspect)),
        ],
        { gap: HEAD.signsGap, align: "center" },
      ),
    ],
    { gap: HEAD.gap, pad: [HEAD.above[gloryRank ?? "none"], 0, HEAD.below, HEAD.wings], align: "center" },
  );
};

const allegianceLines = ({ allegiance }: HallPlayer, phone: boolean): readonly string[] => {
  if (allegiance.length === 0) return [words.season.notOnBoard];
  return phone ? allegiance : [allegiance.join(" · ")];
};

const headName = ({ name: called, own }: HallPlayer, room: number, phone: boolean): UiBox =>
  called === null
    ? name({ name: "", state: "waiting", stateLabel: words.nameWaiting, size: "large" })
    : name({
        name: called,
        room,
        most: HEAD.letters[phone ? "phone" : "desktop"],
        tint: own ? TONE.good : TONE.ink,
        titled: true,
      });

const spokenPicture = (url: string, size: number, label: string, attributes: Record<string, string> = {}): UiNode => ({
  ...image(url, size),
  element: { tag: "span", label, attributes: { role: "img", ...attributes } },
});

const sealMark = (): UiNode =>
  spokenPicture(courtIcon("final-seal"), HEAD.seal, words.shop.sealHolder, { "data-seal-holder": "" });

const orderLine = ({ orderId, orderName }: NonNullable<HallPlayer["order"]>): UiBox =>
  row([icon(courtIcon(orderMeaning(orderId)), ORDER_ICON), text(orderName, TYPE.label, TONE.ink, { lines: 1 })], {
    gap: 6,
    align: "center",
    element: { tag: "div", attributes: { "data-player-order": String(orderId) } },
  });

const heldRealmLines = (realms: readonly HeldRealm[]): UiChildren => [
  ...realms.map(({ id, name: called, mapUrl, order, bonus }) =>
    hallRow({
      key: `realm-${id}`,
      ...realmPicture(mapUrl),
      title: called,
      detail: bonus ?? order?.orderName,
      end: order ? [icon(courtIcon(orderMeaning(order.orderId)), ORDER_ICON)] : undefined,
    }),
  ),
  button(words.app.market, () => void window.open(MARKET, "_blank", "noopener"), { iconUrl: courtIcon("trade") }),
];

const realmsRow = (view: HeldRealmsView, { folds, linkWallet }: HallLinks): UiNode => {
  const lead = courtIcon("realm");
  switch (view.state) {
    case "loading":
      return loadingRows(words.yourRealms, 1);
    case "failed":
      return notice({
        tint: "bad",
        line: words.heldRealmsUnreadable,
        action: button(words.tryAgain, view.retry),
        urgent: true,
      });
    case "unlinked":
      return paneLine({
        key: "realms",
        lead,
        title: words.yourRealms,
        detail: linkWallet ? words.homeStep.linkWallet : words.profile.noWallet,
        end: linkWallet ? [button(words.seasonReward.linkAction, linkWallet, { size: "small" })] : undefined,
      });
    case "empty":
      return paneLine({ key: "realms", lead, title: words.yourRealms, detail: words.noHeldRealms });
    case "held":
      return paneLine({
        key: "realms",
        lead,
        title: words.yourRealms,
        mark: text(String(view.realms.length), TYPE.labelStrong, TONE.muted),
        fold: {
          open: folds.open === "realms",
          toggle: () => folds.toggle("realms"),
          body: () => heldRealmLines(view.realms),
        },
      });
  }
};

const winsBody = (view: HallWinsView, own: boolean, { open }: HallLinks): UiChildren => {
  if (view.state === "loading") return [loadingRows(words.profile.recentGames)];
  if (view.state === "failed") return [serviceFailure("results", view.retry)];
  if (view.state === "none")
    return [emptyState(courtIcon("victory"), own ? words.profile.noGamesOwn : words.profile.noGames)];
  return view.wins.map(({ key, title, ended, painting, place, isPodium, lords, href }) =>
    hallRow({
      key,
      pictureUrl: paintingSources(painting).src,
      title,
      detail: lords === null ? ended : `${ended} · ${lords} ${sharedWords.lords}`,
      end: [text(place, TYPE.strong, isPodium ? TONE.gold : TONE.ink)],
      href,
      press: () => open(href),
    }),
  );
};

const lineAlone = (line: string): UiNode => text(line, TYPE.body, TONE.muted, { align: "center" });

const walletBody = (
  view: HallWalletView,
  { linkWallet, changeBackup, folds }: HallLinks,
  screen: PlaceScreen,
): UiChildren => [
  prizeNotice(view.reward, linkWallet),
  screen.phone &&
    (view.lords !== null || view.fragments !== null) &&
    row(
      [
        figure({
          iconUrl: LORDS_PICTURE,
          value: view.lords ?? sharedWords.unknown,
          caption: sharedWords.lords,
          grow: 1,
        }),
        figure({
          iconUrl: courtIcon("fragment"),
          value: view.fragments ?? sharedWords.unknown,
          caption: sharedWords.fragments.other,
          grow: 1,
        }),
      ],
      { gap: GAP, align: "stretch" },
    ),
  view.unread && serviceFailure("ledger", view.unread),
  !view.hasWallet &&
    !view.unread &&
    view.reward?.status !== "waiting" &&
    linkWallet &&
    button(words.fragmentsPage.linkWallet, linkWallet, { iconUrl: courtIcon("lock") }),
  view.hasWallet &&
    linkWallet &&
    paneLine({
      key: "linked-wallet",
      lead: courtIcon("lock"),
      title: view.prizesGoTo?.name ?? words.profile.noWallet,
      detail: view.prizesGoTo
        ? [words.wallet.prizesGoHere, shortAddress(view.prizesGoTo.address)]
        : words.wallet.nothingPaysOut,
      end: [button(words.launcherFounding.change, linkWallet, { size: "small" })],
    }),
  view.backup && backupRow(view.backup, changeBackup),
  ...view.gifts.map((gift) => giftRow(gift, view.copying)),
  view.copying.failed && notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
  view.purchasesUnread && serviceFailure("purchases", view.purchasesUnread),
  !view.purchases && !view.purchasesUnread && loadingRows(words.purchases.bought, 1),
  view.purchases &&
    paneLine({
      key: "purchases",
      lead: courtIcon("shop"),
      title: words.purchases.bought,
      detail: view.purchases.length === 0 ? words.purchases.nothingBought : undefined,
      mark: view.purchases.length > 0 ? text(String(view.purchases.length), TYPE.labelStrong, TONE.muted) : undefined,
      fold:
        view.purchases.length === 0
          ? undefined
          : {
              open: folds.open === "purchases",
              toggle: () => folds.toggle("purchases"),
              body: () => view.purchases!.map(purchaseLine),
            },
    }),
];

const prizeNotice = (reward: SeasonRewardState | null, linkWallet: HallLinks["linkWallet"]): UiNode | null => {
  if (!reward || reward.status === "unposted" || reward.status === "paid") return null;
  if (reward.status === "waiting")
    return notice({
      tint: reward.urgent ? "bad" : "gold",
      iconUrl: LORDS_PICTURE,
      title: words.seasonReward.waiting(lordsTextOf(reward.lords)),
      line: reward.urgent
        ? words.seasonReward.timeLeftToLink(formatDuration(reward.secondsLeft))
        : words.seasonReward.closesAt(formatDate(reward.deadline)),
      action: linkWallet ? button(words.seasonReward.linkAction, linkWallet, { kind: "send" }) : undefined,
      urgent: reward.urgent,
    });
  return notice({
    tint: "gold",
    iconUrl: courtIcon("hourglass"),
    line: words.seasonReward.sendingBody(shortAddress(reward.wallet)),
  });
};

const backupRow = ({ wallet }: BackupRow, change: () => void): UiBox =>
  paneLine({
    key: "backup-wallet",
    lead: courtIcon("lock"),
    title: words.wallet.backup.title,
    detail: wallet === null ? undefined : shortAddress(wallet),
    end: [button(wallet === null ? words.wallet.backup.add : words.wallet.backup.remove, change, { size: "small" })],
  });

const purchaseLine = (bought: PurchaseRow): UiBox =>
  hallRow({
    key: bought.key,
    lead: [icon(courtIcon(bought.icon), ROW_ICON)],
    title: bought.title,
    detail: bought.detail,
    end: [
      bought.refunded ? chip(words.purchases.refunded, { tint: "gold" }) : text(bought.price, TYPE.strong, TONE.ink),
    ],
    attributes: { "data-purchase": bought.key },
  });

const friendsBody = (view: HallFriendsView, invite: HallInvite, screen: PlaceScreen): UiChildren => {
  const isReading = (!view.friends && !view.retry) || invite.isMaking;
  if (isReading) return [loadingRows(words.referrals.friends)];
  return [
    view.isLeader
      ? text(words.referrals.leaderReward, TYPE.strong, TONE.gold, {
          element: { tag: "p", attributes: { "data-leader": "" } },
        })
      : text(words.referrals.reward, TYPE.strong, TONE.gold),
    ...inviteLines(invite),
    ...friendRows(view, screen),
  ];
};

const friendRows = ({ friends, earned, retry }: HallFriendsView, screen: PlaceScreen): UiChildren => {
  if (!friends) return [retry && serviceFailure("friends", retry)];
  return [
    earned !== null && text(earned, TYPE.label, TONE.gold),
    ...friends.map((friend) => friendRow(friend, screen)),
    friends.length === 0 && lineAlone(words.referrals.noFriends),
  ];
};

const friendRow = (friend: HallFriend, screen: PlaceScreen): UiBox => {
  const { key, name: called, portraitUrl, gloryRank, isOnline, state, chat } = friend;
  const face = ROW_FACE[screen.phone ? "phone" : "desktop"];
  const toChat = button(words.chat.chat, chat);
  const room = hallRowsWidth(screen) - face.room - sizeWithin(toChat, Infinity).width - FRIEND_ROW_GAPS;
  return hallRow({
    key,
    lead: [rankedPortrait({ portraitUrl, own: false, rank: gloryRank }, face)],
    title: name({ name: called, room, most: face.letters, tint: TONE.ink }),
    detail: isOnline
      ? text(`${words.hall.online} · ${words.referrals.states[state]}`, TYPE.label, TONE.good, { lines: 1 })
      : words.referrals.states[state],
    controls: [toChat],
    attributes: { "data-friend-state": state, ...(isOnline && { "data-friend-online": "" }) },
  });
};
