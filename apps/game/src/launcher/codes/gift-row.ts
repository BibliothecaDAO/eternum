import { CODE_PURCHASES } from "@realms-world/identity";

import type { useCopy } from "@/hooks/use-copy";
import { type GiftedSealCode, giftSealShareUrl } from "@/shell/play/gifted-seal-codes";
import { purchaseSummary } from "@/shell/shop/fragment-payment";
import { button, chip, icon, listRow } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const ROW_ICON = 28;

type GiftCopying = ReturnType<typeof useCopy<string>>;

export const giftRow = (
  { code, eventId, redeemed, kind = "seal" }: GiftedSealCode,
  { copy, copied }: GiftCopying,
): UiBox => {
  const { icon: meaning, label } = purchaseSummary(CODE_PURCHASES[kind]);
  const link = `link:${eventId}`;
  return listRow({
    key: eventId,
    lead: [icon(iconUrl(meaning), ROW_ICON)],
    title: code ?? (redeemed ? words.shop.giftCodeUsed : words.shop.gifting),
    detail: words.shop.giftCodeOf(label),
    wraps: true,
    end: redeemed ? [chip(words.shop.giftCodeUsed, { tint: "good" })] : undefined,
    controls:
      redeemed || code === null
        ? undefined
        : [button(copied(link) ? words.shop.copied : words.shop.copyLink, () => copy(link, giftSealShareUrl(code)))],
    attributes: { "data-gifted-code": code ?? eventId },
  });
};
