import "./reward-reveal.css";

import { useEffect, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CODE_PURCHASES, type RedeemCodeKind } from "@realms-world/identity";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { useCopy } from "@/hooks/use-copy";
import { giftSealShareUrl, invalidateGiftedSealCodes, useGiftedSealCodes } from "@/shell/play/gifted-seal-codes";
import { purchaseShowcase } from "@/shell/shop/fragment-payment";
import { Icon } from "@/ui/design-system/icon";
import { HudButton } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";

import type { OfferItem } from "../value/shop-items";

const RevealStage = ({
  title,
  art,
  delivered,
  cards = 0,
  children,
}: {
  title: string;
  art: string;
  delivered?: string;
  cards?: number;
  children: ReactNode;
}) =>
  createPortal(
    <div
      className="reward-reveal"
      data-surface="shell"
      role="dialog"
      aria-label={title}
      data-fragments-delivered={delivered}
      style={{ "--reveal-cards": cards } as CSSProperties}
    >
      <div className="reward-reveal__rays" aria-hidden="true" />
      <div className="reward-reveal__flash" aria-hidden="true" />
      <h2 className="reward-reveal__title">{title}</h2>
      <img className="reward-reveal__art" src={art} alt="" />
      {children}
    </div>,
    document.body,
  );

export type RevealReward = OfferItem & { readonly reason?: string };

export const RewardReveal = ({
  title,
  art,
  rewards,
  reason,
  delivered,
  onCollect,
}: {
  title: string;
  art: string;
  rewards: readonly RevealReward[];
  reason?: string;
  delivered?: string;
  onCollect: () => void;
}) => (
  <RevealStage title={title} art={art} delivered={delivered} cards={rewards.length}>
    {reason && <p className="reward-reveal__reason">{reason}</p>}
    <ul className="reward-reveal__loot">
      {rewards.map((reward, index) => (
        <li
          key={`${reward.label}-${index}`}
          className="reward-reveal__card"
          style={{ "--reveal-card": index } as CSSProperties}
        >
          <Icon name={reward.icon} size={64} />
          <b>{reward.figure}</b>
          <small>{reward.label}</small>
          {reward.reason && <em className="reward-reveal__card-reason">{reward.reason}</em>}
        </li>
      ))}
    </ul>
    <span className="reward-reveal__collect">
      <HudButton kind="primary" onClick={onCollect}>
        {words.shop.collect}
      </HudButton>
    </span>
  </RevealStage>
);

export const GiftReveal = ({
  title,
  art,
  name,
  giftEventId,
  delivered,
  onDone,
}: {
  title: string;
  art: string;
  name: string;
  giftEventId: string | null;
  delivered: string;
  onDone: () => void;
}) => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) : null;
  const queryClient = useQueryClient();
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const code = gifts.find((gift) => gift.eventId === giftEventId)?.code ?? null;
  const { copy, copied } = useCopy<"code" | "link">();
  useEffect(() => {
    void invalidateGiftedSealCodes(queryClient, owner);
  }, [queryClient, owner]);
  return (
    <RevealStage title={title} art={art} delivered={delivered}>
      <div className="reward-reveal__code" data-gift-code={code ?? ""}>
        <small>{words.shop.giftCodeOf(name)}</small>
        <b>{code ?? words.shop.gifting}</b>
        {code && (
          <span className="reward-reveal__code-actions">
            <HudButton kind="secondary" icon="copy" onClick={() => copy("code", code)}>
              {copied("code") ? words.shop.copied : words.shop.copyCode}
            </HudButton>
            <HudButton kind="secondary" icon="share" onClick={() => copy("link", giftSealShareUrl(code))}>
              {copied("link") ? words.shop.copied : words.shop.copyLink}
            </HudButton>
          </span>
        )}
      </div>
      <span className="reward-reveal__collect">
        <HudButton kind="primary" onClick={onDone}>
          {words.shop.done}
        </HudButton>
      </span>
    </RevealStage>
  );
};

export const RedeemedReveal = ({
  granted,
  questBonusPercent,
  onCollect,
}: {
  granted: RedeemCodeKind;
  questBonusPercent: number | null;
  onCollect: () => void;
}) => {
  const showcase = purchaseShowcase(CODE_PURCHASES[granted], questBonusPercent);
  return (
    <RewardReveal title={showcase.revealTitle} art={showcase.art} rewards={showcase.rewards} onCollect={onCollect} />
  );
};
