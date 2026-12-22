import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiTint } from "@/three/ui/ui-look";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { art, closeButton, part } from "./frame-marks";

export interface OrderCostView {
  icon: IconMeaning;
  label: string;
  covered: boolean;
  value: string;
  wait?: string;
}

export interface OrderTrayView {
  kind: "explore" | "move";
  costs: readonly OrderCostView[];
  risk?: string;
  warning?: string;
  refill?: UiNode;
  go?: () => void;
  cancel: () => void;
}

export const orderTray = (look: HudLook, view: OrderTrayView, width: number): UiBox => {
  const { kind, costs, risk, warning, refill, go, cancel } = view;
  const send =
    go &&
    kitOf(look).button(words[kind], go, { kind: "primary", iconUrl: iconUrl(kind), grow: warning ? 1 : undefined });
  return kitOf(look).plate(
    column(
      [
        row(
          [
            row(
              [
                ...costs.flatMap((cost) => costLine(look, cost)),
                risk && text(risk, look.type.strong, look.tone.bad),
                refill,
              ],
              { grow: 1, gap: 10, align: "center", wrap: true },
            ),
            !warning && send,
            closeButton(look, cancel, words.cancel),
          ],
          { gap: 10, align: "center" },
        ),
        warning && kitOf(look).notice({ tint: "bad", iconUrl: iconUrl("raid"), line: warning }),
        warning && send && row([send]),
      ],
      {
        key: "order-tray",
        width,
        gap: 10,
        pad: [10, 12, 10, 12],
        element: part({ tag: "section", label: words[kind] }),
      },
    ),
    { face: "strip" },
  );
};

const costLine = (look: HudLook, { icon, label, covered, value, wait }: OrderCostView): UiNode[] => {
  if (covered)
    return [
      row([art(icon, 20), text(value, look.type.strong, look.tone.ink)], {
        gap: 4,
        align: "center",
        element: { tag: "span", label: `${label} ${value}`, attributes: { role: "img" } },
      }),
    ];
  const short = trayChip(look, icon, label, value, "bad");
  return wait === undefined ? [short] : [short, trayChip(look, "hourglass", words.left, wait)];
};

const trayChip = (look: HudLook, icon: IconMeaning, label: string, value: string, tint?: UiTint): UiBox => ({
  ...kitOf(look).chip(value, { iconUrl: iconUrl(icon), tint }),
  element: { tag: "span", label, attributes: { "data-tone": tint ? "bad" : "calm" } },
});

export const nextOrderTray = (look: HudLook, cancel: () => void, width: number): UiBox =>
  row(
    [
      kitOf(look).plate(
        row([trayChip(look, "hourglass", words.nextOrder, words.afterThisOne)], {
          grow: 2,
          height: 56,
          align: "center",
          justify: "center",
          element: part({ tag: "section" }),
        }),
      ),
      row([kitOf(look).button(words.cancel, cancel, { kind: "quiet", grow: 1 })], {
        grow: 1,
        align: "center",
      }),
    ],
    { key: "next-order", width, gap: 8, align: "center" },
  );
