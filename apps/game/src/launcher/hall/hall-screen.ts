import type { Partner } from "@realms-world/identity";
import { aspectName, formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";

import { PARTNER_MARKS } from "@/shell/partners/partner-check";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { lordsTextOf } from "@/shell/value/ledger";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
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
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { paintingSources } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";

import { giftRow } from "../codes/gift-row";
import { rankedPortrait, ROW_FACE } from "../ranked-portrait";
import { serviceFailure } from "../windows/service-failure";
import { type GuestFrame, guestHallPlace, type HallFrame, hallRowsWidth, ownHallPlace } from "./hall-place";
import type { HallTab } from "./hall-tabs";
import { inviteLines } from "./invite-lines";
import type { HallFriend, HallFriendsView } from "./use-hall-friends";
import type { HallInvite } from "./use-hall-invite";
import type { HallVisitor } from "./use-hall-visitor";
import type { BackupRow, HallWalletView, WalletLine } from "./use-hall-wallet";
import type { HallWinsView } from "./use-hall-wins";
import type { HallPlayer, HeldRealmsView } from "./use-hall-you";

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
const ARROW = 18;
const ORDER_ICON = 20;

const wholeTitle = (title: string | UiNode): UiNode =>
  typeof title === "string" ? text(title, TYPE.strong, TONE.ink, { lines: 2 }) : title;

const hallRow = ({ title, ...options }: Omit<Parameters<typeof listRow>[0], "bare" | "wraps">): UiBox =>
  listRow({ ...options, title: wholeTitle(title), bare: true, wraps: true });

const arrow = (): UiNode => icon(iconUrl("arrow-right"), ARROW);

export interface HallLinks {
  open: (path: string) => void;
  showRealms: () => void;
  linkWallet: (() => void) | null;
  sendLords: (() => void) | null;
  changeBackup: () => void;
  askCode: () => void;
  createRealm: () => void;
  check: (partner: Partner) => void;
}

export type HallPage =
  | { tab: "you"; player: HallPlayer; realms: HeldRealmsView | null }
  | { tab: "wins"; wins: HallWinsView; own: boolean }
  | { tab: "wallet"; wallet: HallWalletView }
  | { tab: "friends"; friends: HallFriendsView; invite: HallInvite };

export interface HallTabs {
  shown: readonly HallTab[];
  choose: (tab: HallTab) => void;
  online: number;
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
    { shown: page.tab, rows: pageBody(page, links, screen), foot: pageAction(page, links) },
    hallPlates(page.tab, tabsOf, screen.phone),
    frame,
    screen,
  );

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
  frame: GuestFrame,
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
      !muted && button(words.chat.message, message, { kind: "primary", iconUrl: iconUrl("chat"), grow: 1 }),
      button(muted ? words.chat.unmute : words.chat.mute, mute, { grow: 1 }),
    ],
    { gap: GAP, grow: 1 },
  );

export const unreadGuestHall = (retry: () => void, frame: GuestFrame, screen: PlaceScreen): UiBox =>
  guestHallPlace({ shown: "unread", rows: [serviceFailure("identity", retry)] }, frame, screen);

export const hallStranger = (
  { line, verb, signIn, signOut }: Extract<HallVisitor, { state: "stranger" }>,
  frame: HallFrame,
  screen: PlaceScreen,
): UiBox =>
  ownHallPlace(
    {
      shown: "stranger",
      rows: [
        text(words.hall.signIn, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
        line !== null && text(line, TYPE.strong, TONE.ink),
        button(verb, signIn, { kind: "primary", size: "large", iconUrl: iconUrl("person") }),
        signOut && button(words.profile.signOut, signOut),
      ],
    },
    null,
    frame,
    screen,
  );

const hallPlates = (chosen: HallTab, { shown, choose, online, lordsWaiting }: HallTabs, phone: boolean) => ({
  label: words.hall.tabsLabel,
  phone,
  chosen,
  choose: (key: string) => {
    const tab = shown.find((each) => each === key);
    if (tab) choose(tab);
  },
  choices: shown.map((key) => ({
    key,
    label: words.hall.tabs[key],
    badge: tabBadge(key, online, lordsWaiting),
  })),
});

const tabBadge = (tab: HallTab, online: number, lordsWaiting: bigint | null) => {
  if (tab === "friends" && online > 0)
    return { word: String(online), label: `${online} ${words.chat.online}`, tint: "good" as const };
  if (tab === "wallet" && lordsWaiting !== null)
    return { label: words.seasonReward.waiting(lordsTextOf(lordsWaiting)), tint: "gold" as const };
  return undefined;
};

function pageBody(page: HallPage, links: HallLinks, screen: PlaceScreen): UiChildren {
  switch (page.tab) {
    case "you":
      return youBody(page.player, page.realms, links, screen);
    case "wins":
      return winsBody(page.wins, page.own, links);
    case "wallet":
      return walletBody(page.wallet, links);
    case "friends":
      return friendsBody(page.friends, page.invite, screen);
  }
}

const footButton = (standing: UiBox, width: number): UiBox => ({ ...standing, width });

function pageAction(page: HallPage, { askCode, sendLords, createRealm }: HallLinks): UiNode | null {
  if (page.tab === "friends") return footButton(button(words.sealCode.haveCode, askCode), FOOT_WIDTH.code);
  if (page.tab === "wallet" && page.wallet.hasWallet && sendLords)
    return footButton(button(words.hall.sendLords, sendLords), FOOT_WIDTH.wide);
  if (page.tab === "you" && page.player.own && page.player.realm === "none")
    return footButton(button(words.homeStep.found, createRealm, { kind: "primary" }), FOOT_WIDTH.wide);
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
    ? text(player.own ? words.season.noRealmYet : words.hall.noRealm, TYPE.strong, TONE.ink, { align: "center" })
    : player.realm &&
      hallRow({
        key: "season-realm",
        lead: [icon(iconUrl("realm"), ROW_ICON)],
        title: player.realm.name,
        detail: player.endedSeason === null ? seasonsRealm(player) : undefined,
      }),
  realms && realmsRow(realms, links),
  player.own &&
    player.realm === "none" &&
    hallRow({
      key: "code",
      lead: [icon(iconUrl("final-seal"), ROW_ICON)],
      title: words.sealCode.haveCode,
      end: [arrow()],
      press: links.askCode,
    }),
  ...player.partners.map(({ partner, tag }) =>
    hallRow({
      key: partner,
      lead: [icon(iconUrl(PARTNER_MARKS[partner]), ROW_ICON)],
      title: words.partnerCheck.player,
      detail: tag ? words.partnerCheck.verified(shortAddress(tag.wallet)) : words.partnerCheck.line(partner),
      controls: tag ? undefined : [button(words.partnerCheck.check, () => links.check(partner))],
      attributes: { "data-partner-check": partner },
    }),
  ),
];

const playerHead = (player: HallPlayer, screen: PlaceScreen): UiBox => {
  const { aspect, sealed, gloryRank } = player;
  const written =
    hallRowsWidth(screen) -
    HEAD.wings -
    HEAD.portrait.room -
    HEAD.gap -
    (aspect === null && !sealed ? 0 : HEAD.sign + HEAD.gap);
  return row(
    [
      rankedPortrait({ portraitUrl: player.portraitUrl, own: player.own, rank: gloryRank }, HEAD.portrait),
      column(
        [
          row([headName(player, written, screen.phone)], {
            element: { tag: "h2", attributes: { "data-player-name": "" } },
          }),
          text(player.allegiance ?? words.season.notOnBoard, TYPE.label, TONE.muted),
          player.order && orderLine(player.order),
        ],
        { gap: 4, grow: 1 },
      ),
      column(
        [
          sealed && sealMark(),
          aspect !== null && spokenPicture(iconUrl(aspectMeaning(aspect)), HEAD.sign, aspectName(aspect)),
        ],
        { gap: HEAD.signsGap, align: "center" },
      ),
    ],
    { gap: HEAD.gap, pad: [HEAD.above[gloryRank ?? "none"], 0, HEAD.below, HEAD.wings], align: "center" },
  );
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
  spokenPicture(iconUrl("final-seal"), HEAD.seal, words.shop.sealHolder, { "data-seal-holder": "" });

const orderLine = ({ orderId, orderName }: NonNullable<HallPlayer["order"]>): UiBox =>
  row([icon(iconUrl(orderMeaning(orderId)), ORDER_ICON), text(orderName, TYPE.label, TONE.ink, { lines: 1 })], {
    gap: 6,
    align: "center",
    element: { tag: "div", attributes: { "data-player-order": String(orderId) } },
  });

const realmsRow = (view: HeldRealmsView, { showRealms, linkWallet }: HallLinks): UiNode => {
  const lead = [icon(iconUrl("realm"), ROW_ICON)];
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
      return hallRow({
        key: "realms",
        lead,
        title: words.yourRealms,
        detail: linkWallet ? words.homeStep.linkWallet : words.profile.noWallet,
        end: linkWallet ? [arrow()] : undefined,
        press: linkWallet ?? undefined,
      });
    case "empty":
      return hallRow({ key: "realms", lead, title: words.yourRealms, detail: words.noHeldRealms });
    case "held":
      return hallRow({
        key: "realms",
        lead,
        title: words.yourRealms,
        end: [text(String(view.realms.length), TYPE.strong, TONE.ink), arrow()],
        press: showRealms,
      });
  }
};

const winsBody = (view: HallWinsView, own: boolean, { open }: HallLinks): UiChildren => {
  if (view.state === "loading") return [loadingRows(words.profile.recentGames)];
  if (view.state === "failed") return [serviceFailure("results", view.retry)];
  if (view.state === "none")
    return [emptyState(iconUrl("victory"), own ? words.profile.noGamesOwn : words.profile.noGames)];
  return view.wins.map(({ key, title, ended, painting, place, isPodium, lords, href }) =>
    hallRow({
      key,
      pictureUrl: paintingSources(painting).src,
      title,
      detail: lords === null ? ended : `${ended} · ${lords} ${sharedWords.lords}`,
      end: [text(place, TYPE.strong, isPodium ? TONE.gold : TONE.ink), arrow()],
      href,
      press: () => open(href),
    }),
  );
};

const lineAlone = (line: string): UiNode => text(line, TYPE.body, TONE.muted, { align: "center" });

const walletBody = (view: HallWalletView, { linkWallet, changeBackup, open }: HallLinks): UiChildren => [
  prizeNotice(view.reward, linkWallet),
  row(
    [
      figure({
        iconUrl: iconUrl("lords"),
        value: view.lords ?? sharedWords.unknown,
        caption: sharedWords.lords,
        grow: 1,
      }),
      figure({
        iconUrl: iconUrl("fragment"),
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
    button(words.fragmentsPage.linkWallet, linkWallet, { iconUrl: iconUrl("lock") }),
  view.hasWallet &&
    hallRow({
      key: "spend-lords",
      lead: [icon(iconUrl("shop"), ROW_ICON)],
      title: words.wallet.spendLords,
      detail: words.wallet.spendLordsLine,
      end: [arrow()],
      press: () => open(FRAGMENTS_PATH),
    }),
  view.hasWallet &&
    linkWallet &&
    hallRow({
      key: "linked-wallet",
      lead: [icon(iconUrl("lock"), ROW_ICON)],
      title: view.prizesGoTo?.name ?? words.profile.noWallet,
      detail: view.prizesGoTo ? shortAddress(view.prizesGoTo.address) : words.wallet.nothingPaysOut,
      end: [arrow()],
      press: linkWallet,
    }),
  view.backup && backupRow(view.backup, changeBackup),
  ...view.gifts.map((gift) => giftRow(gift, view.copying)),
  view.copying.failed && notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
  view.linesUnread && serviceFailure("purchases", view.linesUnread),
  !view.lines && !view.linesUnread && loadingRows(words.purchases.bought),
  view.lines?.length === 0 && lineAlone(words.purchases.nothingBought),
  ...(view.lines ?? []).map(walletLine),
];

const prizeNotice = (reward: SeasonRewardState | null, linkWallet: HallLinks["linkWallet"]): UiNode | null => {
  if (!reward || reward.status === "unposted") return null;
  if (reward.status === "waiting")
    return notice({
      tint: reward.urgent ? "bad" : "gold",
      iconUrl: iconUrl("lords"),
      title: words.seasonReward.waiting(lordsTextOf(reward.lords)),
      line: reward.urgent
        ? words.seasonReward.timeLeftToLink(formatDuration(reward.secondsLeft))
        : words.seasonReward.closesAt(formatDate(reward.deadline)),
      action: linkWallet ? button(words.seasonReward.linkAction, linkWallet, { kind: "primary" }) : undefined,
      urgent: reward.urgent,
    });
  if (reward.status === "sending")
    return notice({
      tint: "gold",
      iconUrl: iconUrl("hourglass"),
      line: words.seasonReward.sendingBody(shortAddress(reward.wallet)),
    });
  const { transactionUrl } = reward;
  return notice({
    tint: "good",
    iconUrl: iconUrl("check"),
    line: `${words.seasonReward.paidTitle(lordsTextOf(reward.lords))} · ${reward.seasonTitle}`,
    action:
      transactionUrl === null
        ? undefined
        : button(words.transaction, () => void window.open(transactionUrl, "_blank", "noopener,noreferrer")),
  });
};

const backupRow = ({ wallet }: BackupRow, change: () => void): UiBox =>
  hallRow({
    key: "backup-wallet",
    lead: [icon(iconUrl("lock"), ROW_ICON)],
    title: words.wallet.backup.title,
    detail: wallet === null ? undefined : shortAddress(wallet),
    controls: [button(wallet === null ? words.wallet.backup.add : words.wallet.backup.remove, change)],
  });

const walletLine = (line: WalletLine): UiBox =>
  hallRow({
    key: `${line.kind}:${line.key}`,
    lead: [icon(iconUrl(line.icon), ROW_ICON)],
    title: line.title,
    detail: line.detail,
    end:
      line.kind === "credit"
        ? undefined
        : [line.refunded ? chip(words.purchases.refunded, { tint: "gold" }) : text(line.price, TYPE.strong, TONE.ink)],
    attributes: { [`data-${line.kind}`]: line.key },
  });

const friendsBody = (view: HallFriendsView, invite: HallInvite, screen: PlaceScreen): UiChildren => {
  const isReading = (!view.friends && !view.retry) || invite.isMaking;
  if (isReading) return [loadingRows(words.referrals.friends)];
  return [
    view.leader
      ? text(words.referrals.leaderReward, TYPE.strong, TONE.gold, {
          element: { tag: "p", attributes: { "data-leader": "" } },
        })
      : text(words.referrals.reward, TYPE.strong, TONE.gold),
    ...inviteLines(invite),
    ...(view.leader ? leaderCodes(view.leader) : []),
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

const leaderCodes = ({ codes, copying }: NonNullable<HallFriendsView["leader"]>): UiNode[] => [
  ...codes.map((code) => giftRow(code, copying)),
  ...(copying.failed ? [notice({ tint: "bad", line: words.invite.copyFailed, urgent: true })] : []),
];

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
