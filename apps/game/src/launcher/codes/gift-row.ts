import { CODE_PURCHASES } from "@realms-world/identity";

import type { useCopy } from "@/hooks/use-copy";
import { type GiftedSealCode, giftSealShareUrl } from "@/shell/play/gifted-seal-codes";
import { purchaseSummary } from "@/shell/shop/fragment-payment";
import { button, chip, icon, listRow, TONE, TYPE } from "@/three/ui/ui-kit";
import { text, type UiBox } from "@/three/ui/ui-node";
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
    title:
      code === null
        ? redeemed
          ? words.shop.giftCodeUsed
          : words.shop.gifting
        : text(code, TYPE.strong, TONE.ink, { lines: 1, leastSize: TYPE.label.size }),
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
