import type { HudLook } from "@/three/ui/hud-look";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { kitOf } from "@/three/ui/ui-kit";
import { relicMeaning, type RelicKind } from "@/ui/design-system/domain-icon-meaning";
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
  slots: readonly RelicSlotView[];
  selected: {
    kind: RelicKind;
    title: string;
    tier: RelicTier | null;
    effect: string;
    ladder: readonly { tier: RelicTier; stat: string; lasts?: string }[];
    activate?: { label: string; busy?: string; disabled: boolean; press: () => void };
  } | null;
}

const SLOT_HEIGHT = 72;
const NOT_HELD = 0.35;

export const relicDock = (view: RelicDockView, look: HudLook): UiBox =>
  column(
    [
      row(
        view.slots.map((slot, at) =>
          relicSlot(slot, slot.kind === view.selected?.kind, edgeOf(at, view.slots.length), look),
        ),
        { gap: 6, element: { tag: "div", label: words.relic.title, attributes: { role: "tablist" } } },
      ),
      view.selected && relicTray(view.selected, look),
    ],
    {
      gap: 4,
      element: { tag: "section", label: words.relic.title, attributes: { "data-army-relics": "" } },
    },
  );

const edgeOf = (at: number, count: number): UiBox["align"] =>
  at === 0 ? "start" : at === count - 1 ? "end" : "center";

const relicSlot = (slot: RelicSlotView, selected: boolean, align: UiBox["align"], look: HudLook): UiBox => {
  const { type, tone } = look;
  const { kind, label, tier, standing, pick } = slot;
  const empty = standing.is === "empty";
  const active = standing.is === "active";
  return kitOf(look).panel({
    face: "bare",
    chosen: selected,
    key: kind,
    grow: 1,
    gap: 1,
    height: SLOT_HEIGHT,
    pad: [6, 0, 8, 0],
    align,
    label,
    press: pick,
    attributes: {
      role: "tab",
      "aria-selected": String(selected),
      "data-relic-slot": kind,
      ...(empty && { "data-empty": "true" }),
      ...(active && { "data-active": "true" }),
    },
    body: [
      row(
        [image(iconUrl(relicMeaning(kind)), 28, { opacity: empty ? NOT_HELD : 1 }), tier && rankGem(look, tier, 20)],
        {
          gap: 2,
          align: "center",
        },
      ),
      text(words.relic.kinds[kind], type.label, empty ? tone.muted : tone.ink, { align: "center", lines: 1 }),
      !empty && text(standing.line, type.label, active ? tone.good : tone.muted, { lines: 1 }),
    ],
  });
};

const relicTray = (selected: NonNullable<RelicDockView["selected"]>, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { kind, effect, activate } = selected;
  return kitOf(look).panel({
    face: "bare",
    label: selected.title,
    attributes: { "data-relic-tray": kind },
    body: [
      row(
        [
          text(effect, type.label, tone.ink, { grow: 1, shrink: true }),
          kitOf(look).mark({
            ...INFO_MARK,
            label: words.relic.tierInfoLabel(words.relic.kinds[kind]),
            tip: relicLadder(selected, look),
          }),
          activate && activateButton(activate, look),
        ],
        { gap: 8, align: "center" },
      ),
    ],
  });
};

const activateButton = (
  { label, busy, disabled, press }: NonNullable<NonNullable<RelicDockView["selected"]>["activate"]>,
  look: HudLook,
): UiBox => {
  const button = kitOf(look).button(busy ?? words.relic.switchOn, press, { inline: true, size: "small", disabled });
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
