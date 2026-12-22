import { CODE_PURCHASES, type InvitedFriendState, type Partner } from "@realms-world/identity";
import { aspectName, formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";

import { PARTNER_MARKS } from "@/shell/partners/partner-check";
import { giftSealShareUrl } from "@/shell/play/gifted-seal-codes";
import { purchaseSummary } from "@/shell/shop/fragment-payment";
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
  portrait,
  tabs,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { APP_LOOK } from "@/three/ui/ui-look";
import { colorOf, column, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { ASPECT_HEX } from "@/tokens";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { paintingAtWidth } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "../windows/service-failure";
import type { HallTab } from "./hall-tabs";
import type { HallFriend, HallFriendsView } from "./use-hall-friends";
import type { HallWalletView, WalletLine } from "./use-hall-wallet";
import type { HallWinsView } from "./use-hall-wins";
import type { HallPlayer, HeldRealmsView } from "./use-hall-you";

const PANEL_WIDTH = 440;
const PHONE_EDGE = 8;
const DESKTOP_EDGE = 60;
const PAD = 14;
const GAP = 10;
const BODY_HEIGHT = { phone: 300, desktop: 380 } as const;
const PORTRAIT = 72;
const ROW_ICON = 28;
const FRIEND_PORTRAIT = 36;
const ARROW = 18;
const THUMB_PIXELS = 96;

export interface HallLinks {
  open: (path: string) => void;
  showRealms: () => void;
  linkWallet: () => void;
  sendLords: () => void;
  invite: () => void;
  check: (partner: Partner) => void;
}

export type HallPage =
  | { tab: "you"; player: HallPlayer; realms: HeldRealmsView | null }
  | { tab: "wins"; wins: HallWinsView; own: boolean }
  | { tab: "wallet"; wallet: HallWalletView }
  | { tab: "friends"; friends: HallFriendsView };

export interface HallTabs {
  shown: readonly HallTab[];
  choose: (tab: HallTab) => void;
  online: number;
  prizeWaits: boolean;
}

export function hallScreen(page: HallPage, tabsOf: HallTabs, links: HallLinks, size: UiPageSize): UiBox {
  const panel = column(
    [
      hallTabs(page.tab, tabsOf),
      column(pageBody(page, links), {
        gap: GAP,
        scroll: { maxHeight: Math.min(BODY_HEIGHT[size.phone ? "phone" : "desktop"], size.height / 2) },
      }),
      pageAction(page, links),
    ],
    {
      width: size.phone ? size.width - PHONE_EDGE * 2 : PANEL_WIDTH,
      gap: PAD,
      pad: [PAD, PAD, PAD, PAD],
      paint: APP_LOOK.surface.card.rest,
      element: { tag: "section", label: words.hall.title, attributes: { "data-hall": page.tab } },
    },
  );
  const edge = size.phone ? PHONE_EDGE : DESKTOP_EDGE;
  return row([panel], {
    width: size.width,
    height: size.height,
    align: size.phone ? "end" : "center",
    justify: size.phone ? "center" : "end",
    pad: [0, edge, size.phone ? PHONE_EDGE : 0, edge],
  });
}

const hallTabs = (chosen: HallTab, { shown, choose, online, prizeWaits }: HallTabs): UiBox =>
  tabs({
    label: words.hall.tabsLabel,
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
      return friendsBody(page.friends);
  }
}

function pageAction(page: HallPage, { invite, sendLords }: HallLinks): UiNode {
  if (page.tab === "friends")
    return button(words.referrals.invite, invite, { kind: "primary", size: "large", iconUrl: iconUrl("share") });
  if (page.tab === "wallet" && page.wallet.hasWallet) return button(words.hall.sendLords, sendLords, { size: "large" });
  return null;
}

const youBody = (player: HallPlayer, realms: HeldRealmsView | null, links: HallLinks): UiChildren => [
  playerHead(player),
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
  player.realm
    ? listRow({
        key: "season-realm",
        lead: [icon(iconUrl("realm"), ROW_ICON)],
        title: player.realm.name,
        detail: player.own ? words.hall.thisSeason : undefined,
        end: [text(player.realm.rank, TYPE.strong, TONE.ink)],
      })
    : text(words.hall.noRealm, TYPE.label, TONE.muted),
  realms && realmsRow(realms, links),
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
  const { aspect, sealed } = player;
  const tint = aspect === null ? undefined : colorOf(ASPECT_HEX[aspect]);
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
              : { iconUrl: iconUrl(aspectMeaning(aspect)), label: aspectName(aspect), size: PORTRAIT / 3, tint },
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
              }),
            ],
            { shrink: true, element: { tag: "h2", attributes: { "data-player-name": "" } } },
          ),
          text(player.allegiance ?? words.season.notOnBoard, TYPE.label, TONE.muted),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    { gap: PAD, align: "center" },
  );
};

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
        detail: words.profile.noWallet,
        controls: [button(words.fragmentsPage.linkWallet, linkWallet)],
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
      pictureUrl: paintingAtWidth(painting, THUMB_PIXELS),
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

const walletBody = (view: HallWalletView, { linkWallet }: HallLinks): UiChildren => [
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
  !view.hasWallet && !view.unread && button(words.fragmentsPage.linkWallet, linkWallet, { iconUrl: iconUrl("lock") }),
  prizeNotice(view.reward, linkWallet),
  ...view.gifts.map((gift) => giftRow(gift, view.copying)),
  view.copying.failed && notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
  view.linesUnread && serviceFailure("purchases", view.linesUnread),
  !view.lines && !view.linesUnread && loadingRows(words.purchases.bought),
  view.lines?.length === 0 && emptyState(iconUrl("backpack"), words.purchases.nothingBought),
  ...(view.lines ?? []).map(walletLine),
];

const prizeNotice = (reward: SeasonRewardState | null, linkWallet: () => void): UiNode => {
  if (!reward || reward.status === "unposted") return null;
  if (reward.status === "waiting")
    return notice({
      tint: reward.urgent ? "bad" : "gold",
      iconUrl: iconUrl("lords"),
      line: `${words.seasonReward.waitingCompact(formatDuration(reward.secondsLeft))} · ${words.seasonReward.closesAt(formatDate(reward.deadline))}`,
      action: button(words.seasonReward.linkAction, linkWallet, { kind: "primary" }),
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
      transactionUrl !== null &&
      button(words.transaction, () => void window.open(transactionUrl, "_blank", "noopener,noreferrer")),
  });
};

const giftRow = (
  { code, eventId, redeemed, kind = "seal" }: HallWalletView["gifts"][number],
  { copy, copied }: HallWalletView["copying"],
): UiBox => {
  const { icon: meaning, label } = purchaseSummary(CODE_PURCHASES[kind]);
  const link = `link:${eventId}`;
  return listRow({
    key: eventId,
    lead: [icon(iconUrl(meaning), ROW_ICON)],
    title: code ?? (redeemed ? words.shop.giftCodeUsed : words.shop.gifting),
    detail: words.shop.giftCodeOf(label),
    end: redeemed ? [chip(words.shop.giftCodeUsed, { tint: "good" })] : undefined,
    controls:
      redeemed || code === null
        ? undefined
        : [button(copied(link) ? words.shop.copied : words.shop.copyLink, () => copy(link, giftSealShareUrl(code)))],
    attributes: { "data-gifted-code": code ?? eventId },
  });
};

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

const friendsBody = ({ friends, earned, retry }: HallFriendsView): UiChildren => {
  if (retry) return [serviceFailure("friends", retry)];
  if (!friends) return [loadingRows(words.referrals.friends)];
  if (friends.length === 0) return [emptyState(iconUrl("people"), words.referrals.noFriends)];
  return [earned !== null && text(earned, TYPE.label, TONE.gold), ...friends.map(friendRow)];
};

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
