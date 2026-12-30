import { groundOf, insideFrame } from "../ui-faces";
import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, row, text, type UiBox } from "../ui-node";

interface UiMenuChoice {
  label: string;
  tint?: UiTint;
  press: () => void;
}

interface UiMenuOptions {
  id: string;
  label: string;
  choices: readonly UiMenuChoice[];
  active: number;
}

const LEAST_WIDTH = 192;
const ROOM = 6;
const BETWEEN = 4;

const menuChoiceId = (id: string, index: number): string => `${id}-${index}`;

export const menuOf =
  (look: UiLook) =>
  ({ id, label, choices, active }: UiMenuOptions): UiBox => {
    const { type } = look;
    const { rest, chosen, hover } = groundOf(look, true);

    const choiceRow = (choice: UiMenuChoice, index: number): UiBox =>
      row([text(choice.label, type.body, tintOf(look, choice.tint ?? "ink"), { lines: 1, shrink: true })], {
        key: menuChoiceId(id, index),
        height: look.control,
        pad: [0, 8, 0, 8],
        align: "center",
        paint: index === active ? chosen : rest,
        hover,
        element: {
          tag: "button",
          press: choice.press,
          showWhen: index === active ? choice.label : undefined,
          attributes: {
            id: menuChoiceId(id, index),
            role: "option",
            "aria-selected": String(index === active),
            tabindex: "-1",
          },
        },
      });

    return column([column([], { width: LEAST_WIDTH, height: 0 }), ...choices.map(choiceRow)], {
      gap: BETWEEN,
      pad: insideFrame(look.frame.card, [ROOM, ROOM, ROOM, ROOM]),
      paint: look.surface.card.rest,
      scroll: {},
      element: { tag: "div", label, attributes: { id, role: "listbox" } },
    });
  };
