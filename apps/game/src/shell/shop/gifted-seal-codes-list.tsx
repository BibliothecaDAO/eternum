import "./gifted-seal-codes-list.css";

import type { ReactNode } from "react";

import { CODE_PURCHASES, type RedeemCodeKind } from "@realms-world/identity";

import { useCopy } from "@/hooks/use-copy";
import { words } from "@/ui/design-system/kit/words";

import { giftSealShareUrl, type GiftedSealCode } from "../play/gifted-seal-codes";
import { purchaseSummary } from "./fragment-payment";

export interface GiftedSealCodesSurface {
  readonly kind: "app" | "hud";
  readonly heading: (title: string) => ReactNode;
  readonly chip: (tone: "good" | "gold", text: string) => ReactNode;
  readonly action: (kind: "quiet" | "secondary", label: string, onClick: () => void) => ReactNode;
  readonly notice: (line: string) => ReactNode;
}

const kindOf = (gift: GiftedSealCode): RedeemCodeKind => gift.kind ?? "seal";

export const GiftedSealCodesList = ({
  gifts,
  surface,
  title = words.shop.giftedCodesTitle,
}: {
  gifts: readonly GiftedSealCode[];
  surface: GiftedSealCodesSurface;
  title?: string;
}) => {
  const { copy, copied: isCopied, failed } = useCopy<string>();
  const renderRow = (gift: GiftedSealCode) => {
    const label = gift.code ?? (gift.redeemed ? words.shop.giftCodeUsed : words.shop.gifting);
    const tone = gift.redeemed ? "good" : "gold";
    const status = gift.redeemed ? words.shop.giftCodeUsed : words.shop.giftCodeReady;
    const canShare = !gift.redeemed && gift.code !== null;
    const codeKey = `code:${gift.eventId}`;
    const linkKey = `link:${gift.eventId}`;
    const rowClass = surface.kind === "hud" ? "shop-sheet-gift-row" : "shop-gift-row";
    const codeClass = surface.kind === "hud" ? "shop-sheet-gift-row__code" : "shop-gift-row__code";
    const actionsClass = surface.kind === "hud" ? "shop-sheet-gift-row__actions" : "shop-gift-row__actions";
    const RowTag = surface.kind === "hud" ? "div" : "li";
    return (
      <RowTag
        key={gift.eventId}
        data-gifted-code={gift.code ?? gift.eventId}
        data-gift-kind={kindOf(gift)}
        className={rowClass}
      >
        <span className={codeClass}>
          <small>{purchaseSummary(CODE_PURCHASES[kindOf(gift)]).label}</small> {label}
        </span>
        {surface.chip(tone, status)}
        {canShare && (
          <span className={actionsClass}>
            {surface.action("quiet", isCopied(codeKey) ? words.shop.copied : words.shop.copyCode, () =>
              copy(codeKey, gift.code!),
            )}
            {surface.action("secondary", isCopied(linkKey) ? words.shop.copied : words.shop.copyLink, () =>
              copy(linkKey, giftSealShareUrl(gift.code!)),
            )}
          </span>
        )}
      </RowTag>
    );
  };
  const copyFailed = failed ? surface.notice(words.invite.copyFailed) : null;

  if (surface.kind === "hud") {
    return (
      <div data-gifted-codes="" className="shop-sheet-gifts">
        {surface.heading(title)}
        {gifts.map(renderRow)}
        {copyFailed}
      </div>
    );
  }
  return (
    <div className="shop-uses" data-gifted-codes>
      {surface.heading(title)}
      <ul className="shop-uses__list">{gifts.map(renderRow)}</ul>
      {copyFailed}
    </div>
  );
};
