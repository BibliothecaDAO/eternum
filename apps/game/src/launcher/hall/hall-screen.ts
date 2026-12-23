import { type InvitedFriendState, type Partner } from "@realms-world/identity";
import { aspectName, formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";

import { PARTNER_MARKS } from "@/shell/partners/partner-check";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { lordsTextOf } from "@/shell/value/ledger";
import type { SeasonRewardState } from "@/shell/value/season-reward-context";
import type { UiPageSize } from "@/three/ui/parts/page";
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
  dockedPanel,
  portrait,
  tabs,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { APP_LOOK } from "@/three/ui/ui-look";
import { column, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { paintingSources } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";

import { giftRow } from "../codes/gift-row";
import { serviceFailure } from "../windows/service-failure";
import type { HallTab } from "./hall-tabs";
import { inviteLines } from "./invite-lines";
import type { HallFriend, HallFriendsView } from "./use-hall-friends";
import type { HallInvite } from "./use-hall-invite";
import type { HallVisitor } from "./use-hall-visitor";
import type { BackupRow, HallWalletView, WalletLine } from "./use-hall-wallet";
import type { HallWinsView } from "./use-hall-wins";
import type { HallPlayer, HeldRealmsView } from "./use-hall-you";

const PANEL_WIDTH = 440;
const GAP = 10;
const BODY_HEIGHT = { phone: 300, desktop: 380 } as const;
const ACTION_HEIGHT = 48;
const PORTRAIT = 72;
const ROW_ICON = 28;
const FRIEND_PORTRAIT = 36;
const ARROW = 18;
const ORDER_ICON = 20;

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
  prizeWaits: boolean;
}

export const hallScreen = (page: HallPage, tabsOf: HallTabs, links: HallLinks, size: UiPageSize): UiBox => {
  const listHeight = Math.min(BODY_HEIGHT[size.phone ? "phone" : "desktop"], size.height / 2);
  const bodyHeight = size.phone ? listHeight : listHeight + GAP + ACTION_HEIGHT;
  const action = pageAction(page, links);
  const body = column(
    [column(pageBody(page, links), { gap: GAP, scroll: { maxHeight: action ? listHeight : bodyHeight } }), action],
    { gap: GAP, grow: 1, justify: "between" },
  );
  return hallPanel([hallTabs(page.tab, tabsOf), size.phone ? body : sameHeight(body, bodyHeight)], page.tab, size);
};

const sameHeight = (body: UiBox, height: number): UiBox =>
  row([column([], { width: 0, height }), body], { align: "stretch" });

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
  size: UiPageSize,
): UiBox =>
  hallPanel(
    [
      column([...youBody(player, null, links), ...winsBody(wins, false, links)], {
        gap: GAP,
        scroll: { maxHeight: Math.min(BODY_HEIGHT[size.phone ? "phone" : "desktop"], size.height / 2) },
      }),
      guest &&
        row(
          [
            !guest.muted &&
              button(words.chat.message, guest.message, { kind: "primary", iconUrl: iconUrl("chat"), grow: 1 }),
            button(guest.muted ? words.chat.unmute : words.chat.mute, guest.mute, { grow: 1 }),
          ],
          { gap: GAP },
        ),
    ],
    "guest",
    size,
  );

export const hallStranger = (
  { line, verb, signIn, signOut }: Extract<HallVisitor, { state: "stranger" }>,
  size: UiPageSize,
): UiBox =>
  hallPanel(
    [
      text(words.hall.signIn, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
      line !== null && text(line, TYPE.strong, TONE.ink),
      button(verb, signIn, { kind: "primary", size: "large", iconUrl: iconUrl("person") }),
      signOut && button(words.profile.signOut, signOut),
    ],
    "stranger",
    size,
  );

export const hallPanel = (body: UiChildren, shown: string, size: UiPageSize): UiBox =>
  dockedPanel(
    { label: words.hall.title, body: () => body, width: PANEL_WIDTH, attributes: { "data-hall": shown } },
    size,
  );

const hallTabs = (chosen: HallTab, { shown, choose, online, prizeWaits }: HallTabs): UiBox =>
  tabs({
    label: words.hall.tabsLabel,
    face: "boxed",
    chosen,
    choose,
    choices: shown.map((key) => ({
      key,
      label: words.hall.tabs[key],
      badge: tabBadge(key, online, prizeWaits),
    })),
  });

const tabBadge = (tab: HallTab, online: number, prizeWaits: boolean) => {
  if (tab === "friends" && online > 0) return { word: String(online), label: `${online} ${words.chat.online}` };
  if (tab === "wallet" && prizeWaits) return { label: words.seasonReward.waitingBadge, tint: "gold" as const };
  return undefined;
};

function pageBody(page: HallPage, links: HallLinks): UiChildren {
  switch (page.tab) {
    case "you":
      return youBody(page.player, page.realms, links);
    case "wins":
      return winsBody(page.wins, page.own, links);
    case "wallet":
      return walletBody(page.wallet, links);
    case "friends":
      return friendsBody(page.friends, page.invite);
  }
}

function pageAction(page: HallPage, { askCode, sendLords }: HallLinks): UiNode | null {
  if (page.tab === "friends") return button(words.sealCode.haveCode, askCode);
  if (page.tab === "wallet" && page.wallet.hasWallet && sendLords)
    return button(words.hall.sendLords, sendLords, { size: "large" });
  return null;
}

const seasonsRealm = ({ own }: HallPlayer): string => (own ? words.hall.thisSeason : words.hall.theirSeason);

const youBody = (player: HallPlayer, realms: HeldRealmsView | null, links: HallLinks): UiChildren => [
  playerHead(player),
  player.endedSeason !== null && text(player.endedSeason, TYPE.strong, TONE.gold, { align: "center" }),
  (player.place !== null || player.glory !== null) &&
    row(
      [
        player.place !== null &&
          figure({ value: player.place, caption: words.hall.inTheRace, tint: "gold", well: true, grow: 1 }),
        player.glory !== null &&
          figure({ value: player.glory, caption: words.aspectPage.glory, tint: "gold", well: true, grow: 1 }),
      ],
      { gap: GAP, align: "stretch" },
    ),
  player.realm === "none"
    ? text(player.own ? words.season.noRealmYet : words.hall.noRealm, TYPE.strong, TONE.ink, { align: "center" })
    : player.realm &&
      listRow({
        key: "season-realm",
        lead: [icon(iconUrl("realm"), ROW_ICON)],
        title: player.realm.name,
        detail: player.endedSeason === null ? seasonsRealm(player) : undefined,
        end: player.realm.rank === null ? undefined : [text(player.realm.rank, TYPE.strong, TONE.ink)],
      }),
  player.own && player.realm === "none" && button(words.homeStep.found, links.createRealm, { kind: "primary" }),
  realms && realmsRow(realms, links),
  player.own &&
    player.realm === "none" &&
    listRow({
      key: "code",
      lead: [icon(iconUrl("final-seal"), ROW_ICON)],
      title: words.sealCode.haveCode,
      end: [icon(iconUrl("arrow-right"), ARROW)],
      press: links.askCode,
    }),
  ...player.partners.map(({ partner, tag }) =>
    listRow({
      key: partner,
      lead: [icon(iconUrl(PARTNER_MARKS[partner]), ROW_ICON)],
      title: words.partnerCheck.player,
      detail: tag ? words.partnerCheck.verified(shortAddress(tag.wallet)) : words.partnerCheck.line(partner),
      controls: tag ? undefined : [button(words.partnerCheck.check, () => links.check(partner))],
      attributes: { "data-partner-check": partner },
    }),
  ),
];

const playerHead = (player: HallPlayer): UiBox => {
  const { aspect, sealed, gloryTier } = player;
  const tint = aspect === null ? undefined : APP_LOOK.aspect[aspect];
  const known =
    player.name === null
      ? { name: "", state: "waiting" as const, stateLabel: words.nameWaiting }
      : { name: player.name };
  return row(
    [
      portrait(player.portraitUrl, player.own, PORTRAIT, {
        marks: {
          bottomRight:
            aspect === null
              ? undefined
              : { iconUrl: iconUrl(aspectMeaning(aspect)), label: aspectName(aspect), size: 24, tint },
        },
      }),
      column(
        [
          row(
            [
              name({
                ...known,
                size: "large",
                tint,
                seal: sealed ? { iconUrl: iconUrl("final-seal"), label: words.shop.sealHolder } : undefined,
                glory: gloryTier,
              }),
            ],
            { shrink: true, element: { tag: "h2", attributes: { "data-player-name": "" } } },
          ),
          text(player.allegiance ?? words.season.notOnBoard, TYPE.label, TONE.muted),
          player.order && orderLine(player.order),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    { gap: 14, align: "center" },
  );
};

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
      return listRow({
        key: "realms",
        lead,
        title: words.yourRealms,
        detail: linkWallet ? words.homeStep.linkWallet : words.profile.noWallet,
        wraps: true,
        controls: linkWallet ? [button(words.linkWallet, linkWallet, { size: "small" })] : undefined,
      });
    case "empty":
      return listRow({ key: "realms", lead, title: words.yourRealms, detail: words.noHeldRealms });
    case "held":
      return listRow({
        key: "realms",
        lead,
        title: words.yourRealms,
        end: [text(String(view.realms.length), TYPE.strong, TONE.ink), icon(iconUrl("arrow-right"), ARROW)],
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
    listRow({
      key,
      pictureUrl: paintingSources(painting).src,
      title,
      detail: ended,
      end: [
        lords !== null && chip(lords, { iconUrl: iconUrl("lords"), tint: "gold" }),
        text(place, TYPE.strong, isPodium ? TONE.gold : TONE.ink),
        icon(iconUrl("arrow-right"), ARROW),
      ],
      href,
      press: () => open(href),
    }),
  );
};

const walletBody = (view: HallWalletView, { linkWallet, changeBackup, open }: HallLinks): UiChildren => [
  row(
    [
      figure({
        iconUrl: iconUrl("lords"),
        value: view.lords ?? sharedWords.unknown,
        caption: sharedWords.lords,
        well: true,
        grow: 1,
      }),
      figure({
        iconUrl: iconUrl("fragment"),
        value: view.fragments ?? sharedWords.unknown,
        caption: sharedWords.fragments.other,
        well: true,
        grow: 1,
      }),
    ],
    { gap: GAP, align: "stretch" },
  ),
  view.unread && serviceFailure("ledger", view.unread),
  !view.hasWallet &&
    !view.unread &&
    linkWallet &&
    button(words.fragmentsPage.linkWallet, linkWallet, { iconUrl: iconUrl("lock") }),
  prizeNotice(view.reward, linkWallet),
  view.hasWallet &&
    listRow({
      key: "spend-lords",
      lead: [icon(iconUrl("shop"), ROW_ICON)],
      title: words.wallet.spendLords,
      detail: words.wallet.spendLordsLine,
      wraps: true,
      end: [icon(iconUrl("arrow-right"), ARROW)],
      press: () => open(FRAGMENTS_PATH),
    }),
  view.hasWallet &&
    linkWallet &&
    listRow({
      key: "linked-wallet",
      lead: [icon(iconUrl("lock"), ROW_ICON)],
      title: view.prizesGoTo?.name ?? words.profile.noWallet,
      detail: view.prizesGoTo ? shortAddress(view.prizesGoTo.address) : words.wallet.nothingPaysOut,
      wraps: true,
      end: [icon(iconUrl("arrow-right"), ARROW)],
      press: linkWallet,
    }),
  view.backup && backupRow(view.backup, changeBackup),
  ...view.gifts.map((gift) => giftRow(gift, view.copying)),
  view.copying.failed && notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
  view.linesUnread && serviceFailure("purchases", view.linesUnread),
  !view.lines && !view.linesUnread && loadingRows(words.purchases.bought),
  view.lines?.length === 0 && emptyState(iconUrl("backpack"), words.purchases.nothingBought),
  ...(view.lines ?? []).map(walletLine),
];

const prizeNotice = (reward: SeasonRewardState | null, linkWallet: HallLinks["linkWallet"]): UiNode | null => {
  if (!reward || reward.status === "unposted") return null;
  if (reward.status === "waiting")
    return notice({
      tint: reward.urgent ? "bad" : "gold",
      iconUrl: iconUrl("lords"),
      line: `${words.seasonReward.waitingCompact(formatDuration(reward.secondsLeft))} · ${words.seasonReward.closesAt(formatDate(reward.deadline))}`,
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
  listRow({
    key: "backup-wallet",
    lead: [icon(iconUrl("lock"), ROW_ICON)],
    title: words.wallet.backup.title,
    detail: wallet === null ? undefined : shortAddress(wallet),
    controls: [button(wallet === null ? words.wallet.backup.add : words.wallet.backup.remove, change)],
  });

const walletLine = (line: WalletLine): UiBox =>
  listRow({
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

const friendsBody = (view: HallFriendsView, invite: HallInvite): UiChildren => {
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
    ...friendRows(view),
  ];
};

const friendRows = ({ friends, earned, retry }: HallFriendsView): UiChildren => {
  if (!friends) return [retry && serviceFailure("friends", retry)];
  return [
    earned !== null && text(earned, TYPE.label, TONE.gold),
    ...friends.map(friendRow),
    friends.length === 0 && emptyState(iconUrl("people"), words.referrals.noFriends),
  ];
};

const leaderCodes = ({ codes, copying }: NonNullable<HallFriendsView["leader"]>): UiNode[] => [
  ...codes.map((code) => giftRow(code, copying)),
  ...(copying.failed ? [notice({ tint: "bad", line: words.invite.copyFailed, urgent: true })] : []),
];

const FRIEND_TINTS = { joined: "muted", reached: "good", paid: "gold" } as const satisfies Record<
  InvitedFriendState,
  string
>;

const friendRow = ({ key, name: called, portraitUrl, isOnline, state, chat }: HallFriend): UiBox =>
  listRow({
    key,
    lead: [portrait(portraitUrl, false, FRIEND_PORTRAIT)],
    title: called,
    detail: isOnline ? words.hall.online : words.referrals.states[state],
    end: isOnline ? [chip(words.referrals.states[state], { tint: FRIEND_TINTS[state] })] : undefined,
    controls: [button(words.chat.chat, chat)],
    attributes: { "data-friend-state": state, ...(isOnline && { "data-friend-online": "" }) },
  });
