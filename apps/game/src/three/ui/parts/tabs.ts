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
  withAlpha,
} from "../ui-node";
import { type BadgeOptions, badgeOf } from "./badge";

export interface TabChoice<Key> {
  key: Key;
  label: string;
  wordless?: boolean;
  line?: string;
  iconUrl?: string;
  href?: string;
  tint?: UiTint;
  badge?: BadgeOptions;
  disabled?: boolean;
  tip?: UiElement["tip"];
}

export interface TabsOptions<Key> {
  label: string;
  choices: readonly TabChoice<Key>[];
  chosen: Key | null;
  choose: (key: Key) => void;
  face?: "plain" | "boxed" | "underlined" | "column" | "doors";
}

const TAB_STEPS: Readonly<Record<string, { from: (index: number, count: number) => number; by: 1 | -1 }>> = {
  ArrowRight: { from: (index) => index + 1, by: 1 },
  ArrowLeft: { from: (index) => index - 1, by: -1 },
  ArrowDown: { from: (index) => index + 1, by: 1 },
  ArrowUp: { from: (index) => index - 1, by: -1 },
  Home: { from: () => 0, by: 1 },
  End: { from: (_, count) => count - 1, by: -1 },
};
const ICON = { beside: 18, alone: 22, above: 32 } as const;
const BOX_PAD = 4;
const COLUMN_PAD = 14;
const UNDERLINE = 2;
const FAINT = 0.45;
const CORNER = 6;
const DOOR = { height: 66, gap: 2, badge: [ICON.above - 8, -4] } as const;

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
    underlined: { height: look.control, sidePad: 12, words: type.control },
    column: { height: look.control, sidePad: 14, words: type.control },
    doors: { height: DOOR.height, sidePad: BOX_PAD, words: type.tab },
  } as const;

  return <Key extends string | number>({ label, choices, chosen, choose, face = "plain" }: TabsOptions<Key>): UiBox => {
    const { height, sidePad, words } = faces[face];
    const entry =
      choices.find(({ key, disabled }) => key === chosen && !disabled) ?? choices.find((each) => !each.disabled);

    const faceOf = (choice: TabChoice<Key>, ink: UiColor, lit: boolean): UiNode[] => {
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
      if (face === "doors")
        return [
          column(
            [
              iconUrl !== undefined &&
                stack([image(iconUrl, ICON.above, { opacity: strength }), mark && { ...mark, offset: DOOR.badge }]),
              text(choice.label, words, fainter(lit ? tone.gold : tone.ink, strength), { lines: 1 }),
            ],
            { gap: DOOR.gap, align: "center" },
          ),
        ];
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

    const tab = (choice: TabChoice<Key>, index: number): UiBox => {
      const { key, tint, disabled = false, line, wordless, tip } = choice;
      const lit = key === chosen;
      const ink = !lit && tint !== undefined ? tintOf(look, tint) : lit ? tone.ink : tone.muted;
      const inside: UiBox = row(faceOf(choice, ink, lit), {
        gap: 6,
        height: line === undefined ? height : height + type.label.line,
        pad: [0, sidePad, 0, sidePad],
        leastSidePad: BOX_PAD,
        align: "center",
        justify: face === "column" ? "start" : "center",
      });
      if (face === "doors")
        return {
          ...inside,
          key: `tab-${key}`,
          grow: 1,
          paint: look.bare.rest,
          hover: disabled || lit ? undefined : look.bare.hover,
          element: {
            tag: choice.href === undefined ? "button" : "a",
            href: disabled ? undefined : choice.href,
            voice: "tab",
            label: choice.badge?.word === undefined ? choice.label : `${choice.label}, ${choice.badge.word}`,
            tip,
            attributes: { ...(lit && { "aria-current": "page" }), ...(disabled && { disabled: "" }) },
            press: disabled ? undefined : () => choose(key),
          },
        };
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
      if (face === "boxed")
        return stack(
          [
            { ...inside, grow: 1 },
            choice.badge && row([badge(choice.badge)], { grow: 1, justify: "end", offset: [CORNER, -CORNER] }),
          ],
          { ...outside, grow: 1, growsFromItself: true },
        );
      if (face !== "underlined") return { ...inside, ...outside };
      return column(
        [
          { ...inside, height: inside.height! - UNDERLINE },
          column([], { height: UNDERLINE, paint: { fill: withAlpha(tone.accent, lit ? 1 : 0) } }),
        ],
        outside,
      );
    };

    const element: UiElement = { tag: "div", label, attributes: { role: "tablist" } };
    if (face === "doors")
      return row(choices.map(tab), {
        paint: look.surface.card.rest,
        element: { tag: "div", label, attributes: { role: "navigation" } },
      });
    if (face === "column")
      return column(choices.map(tab), {
        gap: BOX_PAD,
        pad: [COLUMN_PAD, COLUMN_PAD, COLUMN_PAD, COLUMN_PAD],
        paint: look.surface.card.rest,
        element: { ...element, attributes: { ...element.attributes, "aria-orientation": "vertical" } },
      });
    const strip = row(choices.map(tab), { gap: BOX_PAD, wrap: face !== "boxed", element });
    if (face === "boxed")
      return {
        ...strip,
        grow: 1,
        shrink: true,
        pad: [BOX_PAD, BOX_PAD, BOX_PAD, BOX_PAD],
        paint: look.surface.well.rest,
      };
    if (face === "underlined") return column([strip, column([], { height: 1, paint: { fill: tone.divider } })]);
    return strip;
  };
};
