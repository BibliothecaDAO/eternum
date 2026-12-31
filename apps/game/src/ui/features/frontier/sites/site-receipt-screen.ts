import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { resourceMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatCharge, resourceName } from "@bibliothecadao/types";

import { type MoveAction, moveButton } from "./move-action";

export interface ReceiptView {
  name?: string;
  cleared: string;
  reward?: { resourceId: number; amount: number };
}

export const receiptTitle = (receipt: ReceiptView): string => receipt.name ?? words.siteCleared.reward;

export const receiptSheet = (
  receipt: ReceiptView,
  move: MoveAction | null,
  close: () => void,
  { look, width, height }: FrameSpace,
): UiBox =>
  kitOf(look).frame({
    title: receiptTitle(receipt),
    context: receipt.name ? text(receipt.name, look.type.strong, look.tone.gold) : undefined,
    closing: { label: words.close, close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [receiptLines(receipt, look)],
    actions: move ? [moveButton(move, look)] : undefined,
  });

export const receiptLines = ({ cleared, reward }: ReceiptView, look: HudLook): UiBox => {
  const { type, tone } = look;
  return column(
    [
      row([image(courtIcon("flag"), 24), text(words.siteCleared.cleared(cleared), type.strong, tone.ink)], {
        gap: 8,
        align: "center",
      }),
      reward &&
        row(
          [
            image(courtIcon(resourceMeaning(reward.resourceId)), 28),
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
      receipt.name && text(receipt.name, look.type.heading, look.tone.gold, { element: { tag: "h2" } }),
      receiptLines(receipt, look),
    ],
    { gap: 8, element: { tag: "section", label: receiptTitle(receipt) } },
  );
