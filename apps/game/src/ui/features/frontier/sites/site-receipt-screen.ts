import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { windowsOf } from "@/three/ui/ui-window";
import { iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatCharge, resourceName } from "@bibliothecadao/types";

export interface ReceiptView {
  name: string;
  cleared: string;
  reward?: { resourceId: number; amount: number };
}

export const receiptSheet = (receipt: ReceiptView, close: () => void, { look, width, height }: FrameSpace): UiBox =>
  windowsOf(look).frame({
    title: receipt.name,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [receiptLines(receipt, look)],
  });

export const receiptLines = ({ cleared, reward }: ReceiptView, look: HudLook): UiBox => {
  const { type, tone } = look;
  return column(
    [
      row([image(iconUrl("flag"), 24), text(words.siteCleared.cleared(cleared), type.strong, tone.ink)], {
        gap: 8,
        align: "center",
      }),
      reward &&
        row(
          [
            image(iconUrl(resourceMeaning(reward.resourceId)), 28),
            text(formatCharge(reward.amount), type.strong, tone.ink),
            text(resourceName(reward.resourceId, true), type.body, tone.ink),
          ],
          { gap: 6, align: "center", element: { tag: "div", attributes: { "data-site-rewards": "" } } },
        ),
    ],
    { gap: 8, element: { tag: "section", label: words.siteCleared.reward } },
  );
};

export const receiptSection = (receipt: ReceiptView, look: HudLook): UiBox =>
  column(
    [
      kitOf(look).rule(),
      text(receipt.name, look.type.heading, look.tone.gold, { element: { tag: "h3" } }),
      receiptLines(receipt, look),
    ],
    { gap: 8, element: { tag: "section", label: receipt.name } },
  );
