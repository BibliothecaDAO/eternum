import { CODE_PURCHASES, type RedeemCodeKind } from "@realms-world/identity";

import { purchaseShowcase } from "@/shell/shop/fragment-payment";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import type { OfferItem } from "@/ui/features/frontier/value/shop-items";

import { MessageCard } from "./message-card";

const REWARD_ICON = 40;

export type Reward = OfferItem & { readonly reason?: string };

interface RewardCardProps {
  title: string;

  reason?: string;
  rewards: readonly Reward[];
  onCollect: () => void;
}

export const RewardCard = ({ title, reason, rewards, onCollect }: RewardCardProps) => (
  <MessageCard
    name="reward"
    title={title}
    lines={reason ? [{ text: reason }] : []}
    rows={rewards.map(rewardRow)}
    action={{ label: words.shop.collect, press: onCollect }}
    dismiss={words.close}
    close={onCollect}
  />
);

const rewardRow = ({ icon: picture, figure, label, reason }: Reward, index: number) =>
  windowKit().listRow({
    key: `${label}-${index}`,
    lead: [icon(courtIcon(picture, 128), REWARD_ICON)],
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
  return <RewardCard title={revealTitle} rewards={rewards} onCollect={onCollect} />;
};
