import "./reward-reveal.css";

import { createPortal } from "react-dom";

import { Icon } from "@/ui/design-system/icon";
import { AppButton } from "@/ui/design-system/kit/app-elements";
import { SHOP_WORDS } from "@/ui/design-system/kit/words";

import type { OfferItem } from "../value/shop-items";

export const RewardReveal = ({
  title,
  art,
  rewards,
  delivered,
  onCollect,
}: {
  title: string;
  art: string;
  rewards: readonly OfferItem[];
  delivered: string;
  onCollect: () => void;
}) =>
  createPortal(
    <div
      className="reward-reveal"
      data-surface="shell"
      role="dialog"
      aria-label={title}
      data-fragments-delivered={delivered}
    >
      <div className="reward-reveal__rays" aria-hidden="true" />
      <h2 className="reward-reveal__title">{title}</h2>
      <img className="reward-reveal__art" src={art} alt="" />
      <ul className="reward-reveal__loot">
        {rewards.map((reward, index) => (
          <li key={reward.label} className="reward-reveal__card" style={{ animationDelay: `${300 + index * 150}ms` }}>
            <Icon name={reward.icon} size={64} />
            <b>{reward.figure}</b>
            <small>{reward.label}</small>
          </li>
        ))}
      </ul>
      <AppButton kind="primary" size="lg" className="reward-reveal__collect" onClick={onCollect}>
        {SHOP_WORDS.collect}
      </AppButton>
    </div>,
    document.body,
  );
