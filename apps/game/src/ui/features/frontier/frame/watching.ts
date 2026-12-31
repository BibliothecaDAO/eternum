import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { row, text, type UiBox, type UiInsets, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { AspectId } from "@bibliothecadao/types";

import { HUD_PART } from "./frame-marks";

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
  home: () => void;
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

export const viewerChip = (look: HudLook, view: ViewerView): UiBox =>
  row(
    [
      viewerIdentity(look, view),
      kitOf(look).button(words.launcherVictory.home, view.home, { iconUrl: courtIcon("exit"), size: "small" }),
    ],
    { gap: 6, align: "center" },
  );

const viewerIdentity = (look: HudLook, view: ViewerView): UiBox => {
  const { icon, word, label, figure, waiting, open, press } = view;
  const chip = kitOf(look).chip(word, {
    pill: true,
    iconUrl: icon && courtIcon(icon),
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

export const viewerPanel = (look: HudLook, { title, lines, action, close }: ViewerPanel, room: number): UiBox => {
  const kit = kitOf(look);
  return kit.frame({
    title: words.topBar.account,
    context: title ? text(title, look.type.strong, look.tone.gold) : undefined,
    width: PANEL_WIDTH,
    maxHeight: room,
    attributes: HUD_PART,
    layer: { modal: false, close, closesOutside: true },
    closing: { label: words.close, close },
    body: lines.map((line) => text(line.text, look.type.body, line.tint ? look.tone[line.tint] : look.tone.ink)),
    actions: action && [
      kit.button(action.label, action.press ?? null, {
        kind: "primary",
        href: action.href,
        busy: action.busy ? action.label : undefined,
      }),
    ],
  });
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
          kit.mark({ size: 24, iconUrl: courtIcon("explore"), label: words.visit }),
          crest && kit.mark({ size: 24, iconUrl: courtIcon(crest.icon), label: crest.label, tip: crest.tip }),
          name,
          leave && kit.button(words.leave, leave, { kind: "primary", iconUrl: courtIcon("exit") }),
        ],
        { gap: 8, align: "center" },
      ),
    ],
  });
};
