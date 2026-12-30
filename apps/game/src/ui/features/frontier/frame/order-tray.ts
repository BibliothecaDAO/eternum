import { orderPaths } from "@/three/order-marks";
import { HUD_COLORS } from "@/tokens";
import type { HudLook } from "@/three/ui/hud-look";
import { courtMark, kitOf } from "@/three/ui/ui-kit";
import type { UiTint } from "@/three/ui/ui-look";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { art, closeButton, HUD_PART } from "./frame-marks";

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
    kitOf(look).button(words[kind], go, {
      kind: "primary",
      iconUrl: courtMark(orderPaths[kind], HUD_COLORS.ink),
      grow: warning ? 1 : undefined,
    });
  return kitOf(look).panel({
    face: "strip",
    section: true,
    key: "order-tray",
    width,
    gap: 10,
    pad: [6, 8, 6, 8],
    label: words[kind],
    attributes: HUD_PART,
    body: [
      row(
        [
          row(
            [
              column(
                costs.map((cost) => row(costLine(look, cost), { gap: 6, align: "center" })),
                { gap: 2 },
              ),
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
  });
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
      kitOf(look).panel({
        face: "strip",
        section: true,
        grow: 2,
        attributes: HUD_PART,
        body: [
          row([trayChip(look, "hourglass", words.nextOrder, words.afterThisOne)], {
            height: 56,
            align: "center",
            justify: "center",
          }),
        ],
      }),
      row([kitOf(look).button(words.cancel, cancel, { kind: "quiet", grow: 1 })], {
        grow: 1,
        align: "center",
      }),
    ],
    { key: "next-order", width, gap: 8, align: "center" },
  );
