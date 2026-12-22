import { CODE_PURCHASES, type RedeemCodeKind } from "@realms-world/identity";

import { purchaseShowcase, purchaseSummary } from "@/shell/shop/fragment-payment";
import { icon, listRow } from "@/three/ui/ui-kit";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { OfferItem } from "@/ui/features/frontier/value/shop-items";

import { MessageCard } from "./message-card";

const REWARD_ICON = 40;

export type Reward = OfferItem & { readonly reason?: string };

interface RewardCardProps {
  title: string;
  medal: IconMeaning;
  reason?: string;
  rewards: readonly Reward[];
  onCollect: () => void;
}

export const RewardCard = ({ title, medal, reason, rewards, onCollect }: RewardCardProps) => (
  <MessageCard
    name="reward"
    title={title}
    painting="season-citadel"
    focus={[0.5, 0.3]}
    medal={medal}
    lines={reason ? [{ text: reason }] : []}
    rows={rewards.map(rewardRow)}
    action={{ label: words.shop.collect, press: onCollect }}
    dismiss={words.close}
    close={onCollect}
  />
);

const rewardRow = ({ icon: picture, figure, label, reason }: Reward, index: number) =>
  listRow({
    key: `${label}-${index}`,
    lead: [icon(iconUrl(picture, 128), REWARD_ICON)],
    title: reason ? `${figure} ${label}` : figure,
    detail: reason ?? label,
    wraps: true,
    attributes: { "data-reward": "" },
  });

export const RedeemedCard = ({
  granted,
  questBonusPercent,
  onCollect,
}: {
  granted: RedeemCodeKind;
  questBonusPercent: number | null;
  onCollect: () => void;
}) => {
  const purchase = CODE_PURCHASES[granted];
  const { revealTitle, rewards } = purchaseShowcase(purchase, questBonusPercent);
  return (
    <RewardCard title={revealTitle} medal={purchaseSummary(purchase).icon} rewards={rewards} onCollect={onCollect} />
  );
};
