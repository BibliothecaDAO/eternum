import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiInsets, type UiNode } from "@/three/ui/ui-node";
import { iconUrl, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { AspectId } from "@bibliothecadao/types";

import { HUD_PART, part } from "./frame-marks";

export interface NamedPlayer {
  name: string;
  aspect: AspectId | null;
}

export interface ViewerView {
  icon?: IconMeaning;
  word: string;
  label: string;
  figure?: string;
  waiting?: boolean;
  open?: boolean;
  press?: () => void;
  panel: ViewerPanel | null;
}

export interface ViewerPanel {
  title?: string;
  lines: readonly { text: string; tint?: "bad" | "muted" }[];
  action?: { label: string; busy?: boolean } & (
    | { press: () => unknown; href?: undefined }
    | { href: string; press?: undefined }
  );
  close: () => void;
}

export interface VisitView {
  player: NamedPlayer;
  crest?: { icon: IconMeaning; label: string; tip?: string };
  arriving: boolean;
  leave?: () => void;
}

const PANEL_WIDTH = 288;
const FOOT_PAD: UiInsets = [4, 8, 4, 8];

const nameColor = (look: HudLook, aspect: AspectId | null) => (aspect === null ? look.tone.muted : look.aspect[aspect]);

export const watchedChip = (look: HudLook, { name, aspect }: NamedPlayer, press: () => void): UiBox =>
  kitOf(look).chip(name, {
    pill: true,
    iconUrl: iconUrl("eye"),
    tint: nameColor(look, aspect),
    label: name,
    press,
  });

export const viewerChip = (look: HudLook, view: ViewerView): UiBox => {
  const { icon, word, label, figure, waiting, open, press } = view;
  const chip = kitOf(look).chip(word, {
    pill: true,
    iconUrl: icon && iconUrl(icon),
    label,
    press,
    expanded: open,
    end:
      figure === undefined
        ? undefined
        : row([kitOf(look).rule({ height: 16 }), text(figure, look.type.body, look.tone.ink)], {
            gap: 12,
            align: "center",
          }),
  });
  if (!waiting) return chip;
  return { ...chip, element: { ...chip.element!, attributes: { ...chip.element?.attributes, "aria-busy": "true" } } };
};

export const viewerPanel = (look: HudLook, { title, lines, action, close }: ViewerPanel): UiBox => {
  const kit = kitOf(look);
  const { type, tone } = look;
  return column(
    [
      kit.panel({
        face: "panel",
        section: true,
        pad: [14, 14, 14, 14],
        attributes: HUD_PART,
        body: [
          column(
            [
              title !== undefined && text(title, type.title, tone.ink),
              ...lines.map((line) => text(line.text, type.body, line.tint ? tone[line.tint] : tone.ink)),
              action &&
                kit.button(action.label, action.press ?? null, {
                  kind: "primary",
                  href: action.href,
                  busy: action.busy ? action.label : undefined,
                }),
            ],
            { gap: 8, pad: [6, 0, 0, 0] },
          ),
        ],
      }),
    ],
    {
      width: PANEL_WIDTH,
      element: part({ tag: "div", label: words.topBar.account, layer: { modal: false, close, closesOutside: true } }),
    },
  );
};

export const visitFoot = (look: HudLook, { player, crest, arriving, leave }: VisitView, fills: boolean): UiBox => {
  const kit = kitOf(look);
  const name: UiNode = text(player.name, look.type.body, nameColor(look, player.aspect), {
    grow: fills ? 1 : undefined,
    shrink: true,
    leastSize: look.type.label.size,
    writtenByPlayer: true,
  });
  return kit.panel({
    face: "strip",
    section: true,
    pad: FOOT_PAD,
    label: `${words.visit} ${player.name}`,
    attributes: { ...HUD_PART, role: "status", ...(arriving && { "aria-busy": "true" }) },
    body: [
      row(
        [
          kit.mark({ size: 24, iconUrl: iconUrl("explore"), label: words.visit }),
          crest && kit.mark({ size: 24, iconUrl: iconUrl(crest.icon), label: crest.label, tip: crest.tip }),
          name,
          leave && kit.button(words.leave, leave, { kind: "primary", iconUrl: iconUrl("exit") }),
        ],
        { gap: 8, align: "center" },
      ),
    ],
  });
};
