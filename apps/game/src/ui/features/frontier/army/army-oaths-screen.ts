import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

interface HeldOath {
  icon: IconMeaning;
  name: string;
  effect: string;
  figure: string;
  unit: string;
}

export interface ArmyOathsView {
  held: readonly HeldOath[];
  slots: number;
  most: number;
  hint: boolean;
  toggleHint: () => void;
}

const PICTURE = 24;
const LINE = 26;
const PRESSED_LINE = { phone: 44, computer: 32 } as const;

export const armyOaths = ({ held, slots, most, hint, toggleHint }: ArmyOathsView, isOwn: boolean, look: HudLook) => {
  const { type, tone } = look;
  const free = Math.max(0, slots - held.length);
  const nameWidth = Math.ceil(Math.max(0, ...held.map(({ name }) => textWidth(name, type.strong))));
  return column(
    [
      row(
        [
          text(words.unitDetails.oaths, type.labelStrong, tone.ink),
          column([], { grow: 1 }),
          ...Array.from({ length: Math.max(0, most - slots) }, () => lockSign(look)),
        ],
        { gap: 6, align: "center", height: PICTURE },
      ),
      ...held.map((oath) => oathLine(oath, nameWidth, look)),
      free > 0 && freeLine(free, isOwn ? toggleHint : undefined, look),
      isOwn &&
        hint &&
        text(words.researchTree.oathEarn, type.label, tone.ink, {
          element: { tag: "p", attributes: { role: "status" } },
        }),
    ],
    {
      gap: 4,
      element: {
        tag: "div",
        label: words.researchTree.oathSlots(slots),
        attributes: { role: "group", "data-oath-slots": String(slots) },
      },
    },
  );
};

const lockSign = (look: HudLook): UiBox =>
  row(
    [
      kitOf(look).mark({
        iconUrl: courtIcon("lock"),
        label: words.researchTree.oathLocked,
        size: 24,
        state: "locked",
      }),
    ],
    {
      element: { tag: "span", attributes: { "data-locked": "" } },
    },
  );

const oathLine = ({ icon, name, effect, figure, unit }: HeldOath, nameWidth: number, { type, tone }: HudLook): UiBox =>
  row(
    [
      image(iconUrl(icon), PICTURE),
      column([text(name, type.strong, tone.gold, { lines: 1 })], { width: nameWidth }),
      text(figure, type.strong, tone.good, { lines: 1 }),
      text(unit, type.label, tone.muted, { shrink: true }),
    ],
    {
      key: name,
      gap: 6,
      align: "center",
      height: LINE,
      element: {
        tag: "span",
        label: name,
        tip: `${name}: ${effect}`,
        attributes: { role: "img", "data-filled": "" },
      },
    },
  );

const freeLine = (free: number, press: (() => void) | undefined, look: HudLook): UiBox => {
  const line = row(
    [
      ...Array.from({ length: free }, () =>
        row([image(courtIcon("plus"), PICTURE)], { element: { tag: "span", attributes: { "data-open": "" } } }),
      ),
      text(words.armyInspect.openOathSlot, look.type.strong, look.tone.ink, { lines: 1 }),
    ],
    { gap: 6, align: "center" },
  );
  return kitOf(look).panel({
    face: "bare",
    height: press ? PRESSED_LINE[look.phone ? "phone" : "computer"] : LINE,
    justify: "center",
    label: press && words.armyInspect.openOathSlot,
    press,
    body: [line],
  });
};
