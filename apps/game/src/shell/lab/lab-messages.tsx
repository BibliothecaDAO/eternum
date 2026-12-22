import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";
import { FRIEND_FRAGMENTS } from "@bibliothecadao/types";
import { SEASON_ONE_CARRY, SEASON_THANKS } from "@realms-world/identity";
import type { ReactNode } from "react";
import { useParams } from "react-router-dom";

import { PlacePage } from "@/launcher/place-page";
import { LostPage } from "@/launcher/windows/lost-page";
import { NewsCard } from "@/launcher/windows/news-card";
import { RedeemedCard } from "@/launcher/windows/reward-card";
import { words } from "@/ui/design-system/kit/words";
import { AlertsPopupCard } from "@/ui/features/frontier/alerts-popup";
import type { AccountGift } from "@/ui/features/frontier/gifts/account-gifts";
import { GiftRevealCard } from "@/ui/features/frontier/gifts/gift-reveal";
import { InvitePopupCard } from "@/ui/features/frontier/invite-popup";

import { StarknetBunkerAskCard } from "../cosmetics/starknet-bunker-ask";
import { PageAddress } from "../frame/page-address";
import { LAB_QUEST_BONUS } from "./app-lab-fixtures";

const noop = () => undefined;

const LAB_GIFTS = {
  one: [{ kind: "fragments", amount: 500, reason: "Gift from Ovrr", line: "gift-1-1" }],
  grouped: [
    { kind: "pack", packId: "Expedition", reason: SEASON_THANKS.label, line: "gift-1-1" },
    { kind: "fragments", amount: SEASON_THANKS.fragments, reason: SEASON_THANKS.label, line: "gift-1-2" },
    { kind: "fragments", amount: FRIEND_FRAGMENTS, reason: words.gifts.friendReached("Mira"), line: "gift-1-3" },
    {
      kind: "bunker",
      amount: nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS,
      reason: words.gifts.starknetWallet,
      line: "gift-1-4",
    },
  ],
  referral: [
    { kind: "fragments", amount: FRIEND_FRAGMENTS, reason: words.gifts.friendReached("Mira"), line: "gift-1-1" },
  ],
  invited: [
    { kind: "fragments", amount: FRIEND_FRAGMENTS, reason: words.gifts.sharedWithInviter("Mira"), line: "gift-1-1" },
  ],
  giveaway: [{ kind: "pack", packId: "Welcome", reason: "Gift from Clash of Coins", line: "gift-1-1" }],
  bunker: [
    {
      kind: "bunker",
      amount: nativeFragmentConstants.STARKNET_WALLET_FRAGMENTS,
      reason: words.gifts.starknetWallet,
      line: "gift-1-1",
    },
  ],
  seasonOne: [{ kind: "fragments", amount: 150, reason: SEASON_ONE_CARRY.label, line: "gift-1-1" }],
} satisfies Record<string, readonly AccountGift[]>;

const giftCard = (gifts: readonly AccountGift[]): ReactNode => (
  <GiftRevealCard gifts={gifts} questBonusPercent={LAB_QUEST_BONUS.full} onCollect={noop} />
);

const LAB_MESSAGES = {
  alerts: <AlertsPopupCard ask={{ kind: "remind", act: noop, notNow: noop }} reason="calm" />,
  "alerts-attack": <AlertsPopupCard ask={{ kind: "remind", act: noop, notNow: noop }} reason="attack" />,
  "alerts-install": <AlertsPopupCard ask={{ kind: "install", act: noop, notNow: noop }} reason="calm" />,
  invite: <InvitePopupCard ask={{ close: noop }} />,
  bunker: <StarknetBunkerAskCard ask={{ close: noop }} />,
  news: <NewsCard close={noop} />,
  "gift-one": giftCard(LAB_GIFTS.one),
  "gift-grouped": giftCard(LAB_GIFTS.grouped),
  "gift-referral": giftCard(LAB_GIFTS.referral),
  "gift-invited": giftCard(LAB_GIFTS.invited),
  "gift-giveaway": giftCard(LAB_GIFTS.giveaway),
  "gift-bunker": giftCard(LAB_GIFTS.bunker),
  "gift-season-one": giftCard(LAB_GIFTS.seasonOne),
  redeemed: <RedeemedCard granted="seal" questBonusPercent={LAB_QUEST_BONUS.full} onCollect={noop} />,
} satisfies Record<string, ReactNode>;

export type LabMessageName = keyof typeof LAB_MESSAGES;

export const LabMessage = () => {
  const { name = "" } = useParams();
  if (!Object.hasOwn(LAB_MESSAGES, name)) return <LostPage />;
  return (
    <PageAddress.Provider value="/">
      <PlacePage name="home" />
      {LAB_MESSAGES[name as LabMessageName]}
    </PageAddress.Provider>
  );
};
