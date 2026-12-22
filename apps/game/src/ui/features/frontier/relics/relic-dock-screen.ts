import type { HudLook } from "@/three/ui/hud-look";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { kitOf } from "@/three/ui/ui-kit";
import { RELIC_KINDS, relicMeaning, type RelicKind } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words, type Rank } from "@/ui/design-system/kit/words";

import { INFO_MARK } from "../frame/frame-marks";
import { rankGem } from "../army/army-parts";

type RelicTier = Exclude<Rank, 0>;

interface RelicSlotView {
  kind: RelicKind;
  label: string;
  tier: RelicTier | null;
  standing: { is: "active" | "carried" | "empty"; line: string };
  pick: () => void;
}

export interface RelicDockView {
  active: number;
  slots: readonly RelicSlotView[];
  selected: {
    kind: RelicKind;
    title: string;
    tier: RelicTier | null;
    effect: string;
    meta?: { line: string; active: boolean };
    ladder: readonly { tier: RelicTier; stat: string; lasts?: string }[];
    activate?: { label: string; busy?: string; disabled: boolean; press: () => void };
  } | null;
}

const NARROW_PHONE = 400;

export const relicDock = (view: RelicDockView, look: HudLook, width: number): UiBox => {
  const { type, tone } = look;
  const gap = width <= NARROW_PHONE ? 4 : 6;
  const slotWidth = Math.floor((width - gap * (view.slots.length - 1)) / view.slots.length);
  return column(
    [
      kitOf(look).rule(),
      row(
        [
          text(words.relic.title, type.labelStrong, tone.ink),
          text(words.relic.activeCount(view.active, RELIC_KINDS.length), type.badge, tone.muted, {
            element: { tag: "span", attributes: { "data-relics-summary": "" } },
          }),
        ],
        { justify: "between", align: "center" },
      ),
      row(
        view.slots.map((slot) => relicSlot(slot, slot.kind === view.selected?.kind, look, slotWidth)),
        { gap, element: { tag: "div", label: words.relic.title, attributes: { role: "tablist" } } },
      ),
      view.selected && relicTray(view.selected, look),
    ],
    {
      gap: 8,
      element: { tag: "section", label: words.relic.title, attributes: { "data-army-relics": "" } },
    },
  );
};

const relicSlot = (slot: RelicSlotView, selected: boolean, look: HudLook, width: number): UiBox => {
  const { type, tone } = look;
  const { kind, label, tier, standing, pick } = slot;
  const empty = standing.is === "empty";
  const active = standing.is === "active";
  const told = column(
    [
      row([image(iconUrl(relicMeaning(kind)), 22, { opacity: empty ? 0.4 : 1 }), tier && rankGem(look, tier)], {
        gap: 2,
        height: 22,
        align: "center",
      }),
      text(words.relic.kinds[kind], type.badge, empty ? tone.muted : tone.ink, { align: "center" }),
      text(standing.line, type.badge, active ? tone.good : tone.muted),
    ],
    {
      key: kind,
      width,
      gap: 2,
      pad: [6, 2, 6, 2],
      align: "center",
      element: {
        tag: "button",
        label,
        press: pick,
        attributes: {
          role: "tab",
          "aria-selected": String(selected),
          "data-relic-slot": kind,
          ...(empty && { "data-empty": "true" }),
          ...(active && { "data-active": "true" }),
        },
      },
    },
  );
  return kitOf(look).plate(told, {
    face: empty ? "quiet" : "well",
    chosen: selected,
    edge: active && !selected ? "good" : undefined,
  });
};

const relicTray = (selected: NonNullable<RelicDockView["selected"]>, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { kind, title, tier, effect, meta, activate } = selected;
  const tray = column(
    [
      row(
        [
          image(iconUrl(relicMeaning(kind)), 20),
          text(title, type.strong, tone.ink, { shrink: true }),
          tier && rankGem(look, tier),
          column([], { grow: 1 }),
          kitOf(look).mark({
            ...INFO_MARK,
            label: words.relic.tierInfoLabel(words.relic.kinds[kind]),
            tip: relicLadder(selected, look),
          }),
          activate && activateButton(activate, look),
        ],
        { gap: 6, align: "center" },
      ),
      row(
        [
          text(effect, type.label, tone.muted, { shrink: true }),
          meta && text(meta.line, meta.active ? type.labelStrong : type.label, meta.active ? tone.good : tone.cue),
        ],
        { gap: 8, justify: "between", wrap: true },
      ),
    ],
    {
      gap: 4,
      pad: [8, 8, 8, 8],
      element: { tag: "div", attributes: { "data-relic-tray": kind } },
    },
  );
  return kitOf(look).plate(tray, { face: "well" });
};

const activateButton = (
  { label, busy, disabled, press }: NonNullable<NonNullable<RelicDockView["selected"]>["activate"]>,
  look: HudLook,
): UiBox => {
  const button = kitOf(look).button(busy ?? words.relic.switchOn, press, { kind: "primary", size: "small", disabled });
  return { ...button, element: button.element && { ...button.element, label } };
};

const relicLadder = ({ kind, tier: held, ladder }: NonNullable<RelicDockView["selected"]>, look: HudLook): UiBox => {
  const { type, tone } = look;
  return kitOf(look).tip({
    title: words.relic.tierLadderTitle(words.relic.kinds[kind]),
    lines: [
      ...ladder.map(({ tier, stat, lasts }) => {
        const current = tier === held;
        return row(
          [
            rankGem(look, tier),
            text(stat, current ? type.labelStrong : type.label, current ? tone.ink : tone.muted),
            column([], { grow: 1 }),
            lasts !== undefined && text(lasts, type.label, tone.muted),
          ],
          { gap: 6, align: "center" },
        );
      }),
      kitOf(look).rule(),
      text(words.relic.mergeHint, type.badge, tone.muted),
    ],
    attributes: { "data-relic-ladder": kind },
  });
};
