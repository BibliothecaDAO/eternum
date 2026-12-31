import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatExact, formatShort } from "@bibliothecadao/types";

import { troopChange } from "../army/army-parts";
import { receiptLines, type ReceiptView } from "./site-receipt-screen";

interface StockView {
  icon: IconMeaning;
  name: string;
  amount: number;
}

interface ArmyInRange {
  id: number;
  art: IconMeaning;
  name: string;
  troops?: { now: number; most: number };
  reinforce: () => void;
}

export interface SupplyPostView {
  stock: { endsIn: string; troops: readonly StockView[]; wheat: StockView } | null;
  inRange: readonly ArmyInRange[] | null;
  receipt: ReceiptView;
  close: () => void;
}

const PORTRAIT = 40;

export const supplyPostSheet = (view: SupplyPostView, { look, width, height }: FrameSpace): UiBox =>
  kitOf(look).frame({
    title: words.supplyPost.title,
    context: view.receipt.name
      ? text(view.receipt.name, look.type.labelStrong, look.tone.gold, { lines: 1, shrink: true })
      : undefined,
    closing: { label: words.close, close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [
      column(
        [
          view.stock ? realmStock(view.stock, look) : receiptLines(view.receipt, look),
          view.inRange &&
            band(
              words.supplyPost.inRange,
              text(words.supplyPost.beside(view.inRange.length), look.type.label, look.tone.muted),
              view.inRange.map((army) => armyInRange(army, look)),
              look,
            ),
        ],
        { gap: 12 },
      ),
    ],
  });

const band = (title: string, aside: UiNode, children: UiChildren, look: HudLook): UiBox =>
  column(
    [
      row([text(title, look.type.caps, look.tone.muted, { grow: 1 }), aside], { gap: 12, align: "center" }),
      ...children,
    ],
    { gap: 8, element: { tag: "section", label: title } },
  );

const realmStock = ({ endsIn, troops, wheat }: NonNullable<SupplyPostView["stock"]>, look: HudLook): UiBox =>
  band(
    words.supplyPost.drawsFrom,
    row([image(courtIcon("hourglass"), 16), text(endsIn, look.type.label, look.tone.muted)], {
      gap: 4,
      align: "center",
    }),
    [
      row([...troops.map((store) => amountOf(store, look)), column([], { grow: 1 }), amountOf(wheat, look)], {
        gap: 16,
        align: "center",
        wrap: true,
      }),
    ],
    look,
  );

const amountOf = ({ icon, name, amount }: StockView, { type, tone }: HudLook): UiBox =>
  row([image(courtIcon(icon), 20), text(formatShort(amount), type.strong, amount === 0 ? tone.muted : tone.ink)], {
    key: name,
    gap: 4,
    align: "center",
    element: { tag: "span", label: `${name} ${formatShort(amount)}`, attributes: { role: "img" } },
  });

const armyInRange = ({ id, art, name, troops, reinforce }: ArmyInRange, look: HudLook): UiBox => {
  const { type, tone } = look;
  const gain = troops ? troops.most - troops.now : 0;
  return kitOf(look).panel({
    face: "bare",
    key: String(id),
    pad: [8, 12, 8, 12],
    press: reinforce,
    attributes: { "data-supply-army": "" },
    body: [
      row(
        [
          kitOf(look).portrait(iconUrl(art, 128), false, PORTRAIT, { side: "own" }),
          column([text(name, type.strong, tone.ink), troops && troopChange(troops.now, troops.most, look)], {
            gap: 2,
            grow: 1,
          }),
          gain > 0 && text(words.reinforce.verbAmount(formatExact(gain)), type.strong, tone.good, { lines: 1 }),
        ],
        { gap: 10, align: "center" },
      ),
    ],
  });
};
