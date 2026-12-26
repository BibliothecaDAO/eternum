import { FINGER_PRESS, tintOf, type UiLook, type UiTint } from "../ui-look";
import {
  column,
  fainter,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiColor,
  type UiElement,
  type UiInsets,
} from "../ui-node";
import { textWidth } from "../ui-type";
import { type BadgeOptions, cornerBadgeOf } from "./badge";
import { darkStrip } from "./dark-strip";
import { litPartOf } from "./lit-part";
import { plateOf } from "./plate";

export interface TabChoice<Key> {
  key: Key;
  label: string;
  narrow?: boolean;
  iconUrl?: string;
  tint?: UiTint;
  badge?: BadgeOptions;
  disabled?: boolean;
  tip?: UiElement["tip"];
}

export interface TabsOptions<Key> {
  phone: boolean;
  label: string;
  choices: readonly TabChoice<Key>[];
  chosen: Key | null;
  frameless?: boolean;
  overScene?: boolean;
  choose: (key: Key) => void;
}

const TAB_STEPS: Readonly<Record<string, { from: (index: number, count: number) => number; by: 1 | -1 }>> = {
  ArrowRight: { from: (index) => index + 1, by: 1 },
  ArrowLeft: { from: (index) => index - 1, by: -1 },
  ArrowDown: { from: (index) => index + 1, by: 1 },
  ArrowUp: { from: (index) => index - 1, by: -1 },
  Home: { from: () => 0, by: 1 },
  End: { from: (_, count) => count - 1, by: -1 },
};
const UNDER = {
  height: 54,
  picture: 22,
  letters: { phone: 12, desktop: 13 },
  narrow: { phone: 40, desktop: 70 },
  pad: [6, 4, 9, 4],
  phoneGap: 2,
  phoneAir: 18,
} as const;
const WORDS_ONLY = { height: 36, letters: { phone: 14, desktop: 15 }, side: { phone: 10, desktop: 16 } } as const;
const CROWDED = { from: 4, phone: 12 } as const;
const GAP = 4;
const FAINT = 0.45;

const steppedTo = <Key>(choices: readonly TabChoice<Key>[], index: number, pressed: string): Key | null => {
  const step = TAB_STEPS[pressed];
  if (!step) return null;
  const count = choices.length;
  const start = step.from(index, count) + count;
  for (let tried = 0; tried < count; tried += 1) {
    const choice = choices[(start + tried * step.by + count) % count]!;
    if (!choice.disabled) return choice.key;
  }
  return null;
};

export const tabsOf = (look: UiLook) => {
  const { type, tone } = look;
  const cornerBadge = cornerBadgeOf(look);

  return <Key extends string | number>(options: TabsOptions<Key>): UiBox => {
    const { phone, label, choices, chosen, choose, frameless = false, overScene = false } = options;
    const entry =
      choices.find(({ key, disabled }) => key === chosen && !disabled) ?? choices.find((each) => !each.disabled);

    const pictured = choices.some(({ iconUrl }) => iconUrl !== undefined);

    const pictureOverWord = (choice: TabChoice<Key>, ink: UiColor): UiBox => {
      const strength = choice.disabled ? FAINT : 1;
      const at = phone ? "phone" : "desktop";
      const { height, letters } = pictured ? UNDER : WORDS_ONLY;
      const beside = WORDS_ONLY.side[at];
      const pad: UiInsets = pictured ? UNDER.pad : [0, beside, 0, beside];
      const crowded = phone && !pictured && choices.length >= CROWDED.from;
      const size = crowded ? CROWDED.phone : letters[at];
      const written = { ...type.labelStrong, size, line: size + 3 };
      const word = text(choice.label, written, fainter(ink, strength), { lines: 1 });
      const share = phone && pictured ? textWidth(choice.label, written) + UNDER.phoneAir : 1;
      return column(
        [choice.iconUrl !== undefined && image(choice.iconUrl, UNDER.picture, { opacity: strength }), word],
        {
          height,
          pad,
          leastPress: FINGER_PRESS,
          ...(!pictured && { shrink: true, leastSidePad: GAP }),
          align: "center",
          justify: choice.iconUrl ? "between" : "center",
          ...(choice.narrow ? { width: UNDER.narrow[at] } : { grow: share, growsFromItself: true }),
        },
      );
    };

    const withItsBadge = (face: UiBox, badge: BadgeOptions | undefined): UiBox => {
      if (!badge) return face;
      const { height, pad, leastSidePad, align, justify, children, ...outside } = face;
      const word = column(children, { grow: 1, height, pad, leastSidePad, align, justify });
      return { ...outside, ...stack([word, cornerBadge(badge, { right: "end" })], { height, justify: "end" }) };
    };

    const tab = (choice: TabChoice<Key>, index: number): UiBox => {
      const { key, tint, disabled = false, tip } = choice;
      const lit = key === chosen;
      const ink = !lit && tint !== undefined ? tintOf(look, tint) : lit ? tone.gold : tone.ink;
      const element: UiElement = {
        tag: "button",
        voice: "tab",
        tip,
        attributes: {
          role: "tab",
          "aria-selected": String(lit),
          tabindex: choice === entry ? "0" : "-1",
          ...(disabled && { disabled: "" }),
        },
        press: disabled ? undefined : () => choose(key),
        steer: (pressed) => {
          const next = steppedTo(choices, index, pressed);
          if (next === null) return null;
          choose(next);
          return `tab-${next}`;
        },
      };
      const face = { ...withItsBadge(pictureOverWord(choice, ink), choice.badge), key: `tab-${key}`, element };
      if (frameless) return lit ? litPartOf(look)(face) : { ...face, hover: look.bare.hover };
      return plateOf(look)(face, { face: pictured ? "block" : "light", chosen: lit, off: disabled });
    };

    const element: UiElement = { tag: "div", label, attributes: { role: "tablist" } };
    return row(choices.map(tab), {
      gap: phone && pictured ? UNDER.phoneGap : GAP,
      element,
      grow: 1,
      paint: overScene ? darkStrip(look) : undefined,
    });
  };
};
