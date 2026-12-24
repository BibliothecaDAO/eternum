import { tintOf, type UiLook, type UiTint } from "../ui-look";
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
  type UiNode,
} from "../ui-node";
import { textWidth } from "../ui-type";
import { type BadgeOptions, badgeOf } from "./badge";
import { plateOf } from "./plate";

export interface TabChoice<Key> {
  key: Key;
  label: string;
  wordless?: boolean;
  narrow?: boolean;
  line?: string;
  iconUrl?: string;
  tint?: UiTint;
  badge?: BadgeOptions;
  disabled?: boolean;
  tip?: UiElement["tip"];
}

export type TabsFace = { face?: "plain" | "boxed" } | { face: "under"; phone: boolean };

export type TabsOptions<Key> = TabsFace & {
  label: string;
  choices: readonly TabChoice<Key>[];
  chosen: Key | null;
  choose: (key: Key) => void;
};

const TAB_STEPS: Readonly<Record<string, { from: (index: number, count: number) => number; by: 1 | -1 }>> = {
  ArrowRight: { from: (index) => index + 1, by: 1 },
  ArrowLeft: { from: (index) => index - 1, by: -1 },
  ArrowDown: { from: (index) => index + 1, by: 1 },
  ArrowUp: { from: (index) => index - 1, by: -1 },
  Home: { from: () => 0, by: 1 },
  End: { from: (_, count) => count - 1, by: -1 },
};
const ICON = { beside: 18, alone: 22 } as const;
const UNDER = {
  height: 54,
  picture: 22,
  letters: { phone: 12, desktop: 13 },
  narrow: { phone: 40, desktop: 70 },
  pad: [6, 4, 6, 4],
  phoneGap: 2,
  phoneAir: 18,
} as const;
const WORDS_ONLY = { height: 44, letters: { phone: 14, desktop: 15 }, pad: [0, 4, 0, 4] } as const;
const CROWDED = { from: 4, phone: 12 } as const;
const BOX_PAD = 4;
const FAINT = 0.45;
const CORNER = 6;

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
  const badge = badgeOf(look);

  const faces = {
    plain: { height: look.control, sidePad: 12, words: type.control },
    boxed: {
      height: look.control - 2 * (BOX_PAD + 1),
      sidePad: 16,
      words: { ...type.control, size: type.label.size },
    },
  } as const;

  return <Key extends string | number>(options: TabsOptions<Key>): UiBox => {
    const { label, choices, chosen, choose, face = "plain" } = options;
    const { height, sidePad, words } = faces[face === "boxed" ? "boxed" : "plain"];
    const entry =
      choices.find(({ key, disabled }) => key === chosen && !disabled) ?? choices.find((each) => !each.disabled);

    const faceOf = (choice: TabChoice<Key>, ink: UiColor): UiNode[] => {
      const { iconUrl, line, wordless, disabled } = choice;
      const strength = disabled ? FAINT : 1;
      const mark = choice.badge && badge(choice.badge);
      if (wordless && iconUrl !== undefined) {
        const picture = image(iconUrl, ICON.alone, { opacity: strength });
        return [
          mark
            ? stack([picture, { ...mark, offset: [ICON.alone / 2, ICON.alone / 3] }], {
                align: "center",
                justify: "center",
              })
            : picture,
        ];
      }
      const besideWord = face === "boxed" ? undefined : mark;
      const word = text(choice.label, words, fainter(ink, strength), { shrink: true, lines: 1 });
      return [
        ...(iconUrl === undefined ? [] : [image(iconUrl, ICON.beside, { opacity: strength })]),
        line === undefined
          ? word
          : column([word, text(line, type.label, fainter(tone.muted, strength), { shrink: true, lines: 1 })], {
              shrink: true,
            }),
        ...(besideWord ? [besideWord] : []),
      ];
    };

    const pictured = choices.some(({ iconUrl }) => iconUrl !== undefined);

    const pictureOverWord = (choice: TabChoice<Key>, ink: UiColor, phone: boolean): UiBox => {
      const strength = choice.disabled ? FAINT : 1;
      const at = phone ? "phone" : "desktop";
      const { height, letters, pad } = pictured ? UNDER : WORDS_ONLY;
      const crowded = phone && !pictured && choices.length >= CROWDED.from;
      const size = crowded ? CROWDED.phone : letters[at];
      const written = { ...type.labelStrong, size, line: size + 3 };
      const word = text(choice.label, written, fainter(ink, strength), { lines: 1 });
      const share = phone && pictured ? textWidth(choice.label, written) + UNDER.phoneAir : 1;
      return column(
        [
          choice.iconUrl !== undefined && image(choice.iconUrl, UNDER.picture, { opacity: strength }),
          choice.badge ? row([word, badge(choice.badge)], { gap: 4, align: "center" }) : word,
        ],
        {
          height,
          pad,
          align: "center",
          justify: choice.iconUrl ? "between" : "center",
          ...(choice.narrow ? { width: UNDER.narrow[at] } : { grow: share, growsFromItself: true }),
        },
      );
    };

    const tab = (choice: TabChoice<Key>, index: number): UiBox => {
      const { key, tint, disabled = false, line, wordless, tip } = choice;
      const lit = key === chosen;
      const ink = !lit && tint !== undefined ? tintOf(look, tint) : lit ? tone.gold : tone.ink;
      const inside: UiBox = row(faceOf(choice, ink), {
        gap: 6,
        height: line === undefined ? height : height + type.label.line,
        pad: [0, sidePad, 0, sidePad],
        leastSidePad: BOX_PAD,
        align: "center",
        justify: "center",
      });
      const outside: Pick<UiBox, "key" | "shrink" | "paint" | "hover" | "element"> = {
        key: `tab-${key}`,
        shrink: true,
        paint: lit ? look.bare.chosen : look.bare.rest,
        hover: disabled || lit ? undefined : look.bare.hover,
        element: {
          tag: "button",
          voice: "tab",
          label: wordless ? choice.label : undefined,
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
        },
      };
      if (options.face === "under") {
        const { key: named, element } = outside;
        return plateOf(look)(
          { ...pictureOverWord(choice, ink, options.phone), key: named, element },
          { face: pictured ? "block" : "button", chosen: lit, off: disabled },
        );
      }
      if (face === "boxed")
        return stack(
          [
            { ...inside, grow: 1 },
            choice.badge && row([badge(choice.badge)], { grow: 1, justify: "end", offset: [CORNER, -CORNER] }),
          ],
          { ...outside, grow: 1, growsFromItself: true },
        );
      return { ...inside, ...outside };
    };

    const element: UiElement = { tag: "div", label, attributes: { role: "tablist" } };
    const strip = row(choices.map(tab), {
      gap: options.face === "under" && options.phone && pictured ? UNDER.phoneGap : BOX_PAD,
      wrap: face === "plain",
      element,
      grow: face === "under" ? 1 : undefined,
    });
    if (face === "boxed")
      return {
        ...strip,
        grow: 1,
        shrink: true,
        pad: [BOX_PAD, BOX_PAD, BOX_PAD, BOX_PAD],
        paint: look.surface.well.rest,
      };
    return strip;
  };
};
