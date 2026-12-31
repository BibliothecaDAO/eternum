import { CODE_PURCHASES } from "@realms-world/identity";

import type { useCopy } from "@/hooks/use-copy";
import { type GiftedSealCode, giftSealShareUrl } from "@/shell/play/gifted-seal-codes";
import { purchaseSummary } from "@/shell/shop/fragment-payment";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { text, type UiBox } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

const ROW_ICON = 28;

type GiftCopying = ReturnType<typeof useCopy<string>>;

export const giftRow = (
  { code, eventId, redeemed, kind = "seal" }: GiftedSealCode,
  { copy, copied }: GiftCopying,
): UiBox => {
  const { icon: meaning, label } = purchaseSummary(CODE_PURCHASES[kind]);
  const link = `link:${eventId}`;
  return windowKit().listRow({
    key: eventId,
    lead: [icon(courtIcon(meaning), ROW_ICON)],
    title:
      code === null
        ? redeemed
          ? words.shop.giftCodeUsed
          : words.shop.gifting
        : text(code, windowKit().look.type.strong, windowKit().look.tone.ink, {
            lines: 1,
            leastSize: windowKit().look.type.label.size,
          }),
    detail: words.shop.giftCodeOf(label),
    wraps: true,
    end: redeemed ? [windowKit().chip(words.shop.giftCodeUsed, { tint: "good" })] : undefined,
    controls:
      redeemed || code === null
        ? undefined
        : [
            windowKit().button(copied(link) ? words.shop.copied : words.shop.copyLink, () =>
              copy(link, giftSealShareUrl(code)),
            ),
          ],
    attributes: { "data-gifted-code": code ?? eventId },
  });
};
