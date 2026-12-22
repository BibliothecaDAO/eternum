import type { UiLook } from "../ui-look";
import { column, fainter, image, row, text, type UiBox, type UiElement } from "../ui-node";

interface UiMenuChoice {
  label: string;
  iconUrl?: string;
  hint?: string;
  press: () => void;
  chosen?: boolean;
  disabled?: boolean;
}

interface UiMenuOptions extends Pick<UiBox, "key" | "width"> {
  label: string;
  head?: { title: string; place?: string };
  choices: readonly UiMenuChoice[];
  id: string;
  active?: number;
}

const LEAST_WIDTH = 192;
const ICON = 16;
const EDGE = 12;
const BETWEEN = 4;
const DISABLED = 0.45;

const STEPS: Readonly<Record<string, (reachable: readonly number[], from: number) => number | undefined>> = {
  ArrowDown: (reachable, from) => reachable.find((index) => index > from) ?? reachable[0],
  ArrowUp: (reachable, from) => reachable.findLast((index) => index < from) ?? reachable.at(-1),
  Home: (reachable) => reachable[0],
  End: (reachable) => reachable.at(-1),
};

export const menuChoiceId = (id: string, index: number): string => `${id}-${index}`;

export const menuOf =
  (look: UiLook) =>
  ({ label, head, choices, id, active, ...placement }: UiMenuOptions): UiBox => {
    const { type, tone } = look;
    const { rest, chosen: lit, off, hover } = look.surface.row;
    const reachable = choices.flatMap(({ disabled }, index) => (disabled ? [] : [index]));
    const suggests = active !== undefined;

    const choiceRow = (choice: UiMenuChoice, index: number): UiBox => {
      const { iconUrl, hint, chosen, disabled } = choice;
      const ink = chosen ? tone.accent : tone.ink;
      const strength = disabled ? DISABLED : 1;
      return row(
        [
          row(
            [
              iconUrl !== undefined && image(iconUrl, ICON, { opacity: strength }),
              text(choice.label, chosen ? type.strong : type.body, fainter(ink, strength), { lines: 1, shrink: true }),
            ],
            { gap: 8, align: "center", shrink: true },
          ),
          hint !== undefined && text(hint, type.label, fainter(tone.muted, strength)),
        ],
        {
          key: menuChoiceId(id, index),
          height: look.control,
          gap: 8,
          pad: [0, 8, 0, 8],
          align: "center",
          justify: "between",
          paint: disabled ? off : chosen || index === active ? lit : rest,
          hover: disabled || chosen ? undefined : hover,
          element: elementOf(choice, index),
        },
      );
    };

    const elementOf = ({ chosen, disabled, press }: UiMenuChoice, index: number): UiElement => {
      const attributes: Record<string, string> = {
        id: menuChoiceId(id, index),
        role: suggests ? "option" : chosen === undefined ? "menuitem" : "menuitemradio",
        ...(suggests && { "aria-selected": String(index === active), tabindex: "-1" }),
        ...(!suggests && chosen !== undefined && { "aria-checked": String(chosen) }),
        ...(disabled && { disabled: "" }),
      };
      const steer = (key: string): string | null => {
        const next = STEPS[key]?.(reachable, index);
        return next === undefined ? null : menuChoiceId(id, next);
      };
      return { tag: "button", attributes, press: disabled ? undefined : press, steer };
    };

    const headRow = ({ title, place }: NonNullable<UiMenuOptions["head"]>): UiBox =>
      column(
        [
          row(
            [
              text(title, type.label, tone.muted, { lines: 1, shrink: true }),
              place && text(place, type.label, tone.muted),
            ],
            {
              gap: 8,
              pad: [4, 8, 4, 8],
              justify: "between",
            },
          ),
          column([], { height: 1, paint: { fill: tone.divider } }),
        ],
        { pad: [0, 0, 4, 0] },
      );

    return column([column([], { width: LEAST_WIDTH, height: 0 }), head && headRow(head), ...choices.map(choiceRow)], {
      ...placement,
      gap: BETWEEN,
      pad: [EDGE, EDGE, EDGE, EDGE],
      paint: look.surface.card.rest,
      element: { tag: "div", label, attributes: { id, role: suggests ? "listbox" : "menu" } },
    });
  };
