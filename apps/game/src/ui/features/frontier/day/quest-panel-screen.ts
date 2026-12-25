import type { HudLook } from "@/three/ui/hud-look";
import type { UiTint } from "@/three/ui/ui-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { HUD_PART } from "../frame/frame-marks";

const WIDEST = 620;
const PICTURE = { phone: 56, desktop: 88 } as const;
const BODY_SIDES = 36;
const ROOM = 10;

interface QuestPanel {
  tint: UiTint;
  pictureUrl: string;
  pictureWhole?: boolean;
  mark?: { url: string; label: string };
  kicker: string;
  title: string;
  label: string;
  controls: UiChildren;
  attributes: Readonly<Record<string, string>>;
  body: UiChildren;
}

export const questBodyWidth = (look: HudLook, width: number): number =>
  cardWidth(look, width) - pictureSize(look) - BODY_SIDES;

const cardWidth = (look: HudLook, width: number): number => Math.min(WIDEST, width) - (look.frame.sheet + ROOM) * 2;

const pictureSize = (look: HudLook): number => PICTURE[look.phone ? "phone" : "desktop"];

export const questPanel = (panel: QuestPanel, look: HudLook, width: number): UiBox => {
  const { tint, pictureUrl, pictureWhole, mark, kicker, title, label, controls, attributes, body } = panel;
  const kit = kitOf(look);
  const card = kit.card({
    width: cardWidth(look, width),
    pictureAt: "side",
    pictureSize: pictureSize(look),
    pictureUrl,
    pictureWhole,
    pictureMark: mark && kit.mark({ iconUrl: mark.url, label: mark.label, size: 24, state: "open", tint }),
    kicker: look.phone ? undefined : kicker,
    title,
    corner: row(controls, { gap: 4, align: "center" }),
    foot: column(body, { gap: look.phone ? 4 : 2 }),
  });
  return kit.panel({
    face: "panel",
    width: Math.min(WIDEST, width),
    pad: [ROOM, ROOM, ROOM, ROOM],
    section: true,
    label,
    attributes: { ...HUD_PART, ...attributes },
    body: [card],
  });
};

export const questClose = (close: () => void, look: HudLook): UiBox =>
  kitOf(look).iconButton(words.close, iconUrl("close"), close, { size: "small", kind: "quiet" });

export const questDone = (label: string, look: HudLook, tint: UiTint = "good"): UiBox =>
  row([kitOf(look).badge({ iconUrl: iconUrl("check"), label, tint, size: "large" })], {
    element: { tag: "span", attributes: { "data-quest-check": "" } },
  });

export const questLine = (parts: UiChildren, end?: UiNode): UiBox =>
  row(
    [
      row(parts, {
        gap: 6,
        align: "center",
        grow: 1,
        element: { tag: "span", attributes: { "data-quest-objective": "" } },
      }),
      end,
    ],
    { gap: 8, align: "center" },
  );
