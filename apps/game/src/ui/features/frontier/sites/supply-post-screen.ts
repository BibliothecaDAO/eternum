import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { windowsOf } from "@/three/ui/ui-window";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { formatExact, formatShort } from "@bibliothecadao/types";

import { receiptLines, type ReceiptView } from "./site-receipt-screen";
import { TARGET_MARKS } from "./site-marks";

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
  site: string;
  stock: { endsIn: string; troops: readonly StockView[]; wheat: StockView } | null;
  inRange: readonly ArmyInRange[] | null;
  receipt: ReceiptView;
  close: () => void;
}

const PORTRAIT = 40;

export const supplyPostSheet = (view: SupplyPostView, { look, width, height }: FrameSpace): UiBox =>
  windowsOf(look).frame({
    title: words.supplyPost.title,
    cue: [kitOf(look).chip(view.site, { iconUrl: iconUrl(TARGET_MARKS.VeilBoss.icon) })],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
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
    row([image(iconUrl("hourglass"), 16), text(endsIn, look.type.label, look.tone.muted)], { gap: 4, align: "center" }),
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
  row([image(iconUrl(icon), 20), text(formatShort(amount), type.strong, amount === 0 ? tone.muted : tone.ink)], {
    key: name,
    gap: 4,
    align: "center",
    element: { tag: "span", label: `${name} ${formatShort(amount)}`, attributes: { role: "img" } },
  });

const armyInRange = ({ id, art, name, troops, reinforce }: ArmyInRange, look: HudLook): UiBox => {
  const { type, tone } = look;
  const gain = troops ? troops.most - troops.now : 0;
  return kitOf(look).plate(
    row(
      [
        kitOf(look).portrait(iconUrl(art, 128), false, PORTRAIT),
        column(
          [
            text(name, type.strong, tone.ink),
            troops &&
              row(
                [
                  text(formatExact(troops.now), type.body, tone.ink),
                  text("→", type.body, tone.muted),
                  text(formatExact(troops.most), type.body, tone.good),
                ],
                { gap: 4, wrap: true },
              ),
          ],
          { gap: 2, grow: 1 },
        ),
        gain > 0 && kitOf(look).chip(formatShort(gain, { signed: true }), { iconUrl: iconUrl(art), tint: "good" }),
      ],
      {
        key: String(id),
        gap: 10,
        align: "center",
        pad: [8, 12, 8, 12],
        element: { tag: "button", press: reinforce, attributes: { "data-supply-army": "" } },
      },
    ),
    { face: "quiet" },
  );
};
