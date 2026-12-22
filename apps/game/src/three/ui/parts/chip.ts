import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { fainter, image, row, stack, text, type UiBox, type UiColor, type UiElement, type UiNode } from "../ui-node";
import { barOf, type BarOptions } from "./bar";

export interface ChipOptions {
  iconUrl?: string;
  label?: string;
  tint?: UiTint;
  pill?: boolean;
  press?: () => void;
  expanded?: boolean;
  tip?: UiElement["tip"];
  bar?: Pick<BarOptions, "value" | "max" | "tint">;
  end?: UiNode;
}

const PILL = { sidePad: 12, iconSize: 20, gap: 8 } as const;
const BAR_HEIGHT = 3;

export const chipOf = (look: UiLook) => {
  const { tone, type, radius } = look;
  const bar = barOf(look);

  const elementOf = ({ label, tip, press, expanded }: ChipOptions): UiElement | undefined => {
    const opens = expanded === undefined ? undefined : { "aria-expanded": String(expanded) };
    if (press) return { tag: "button", label, press, tip, attributes: opens };
    if (label === undefined && tip === undefined) return undefined;
    return { tag: "span", label, tip, attributes: label === undefined ? undefined : { role: "img" } };
  };

  return (word: string, options: ChipOptions = {}): UiBox => {
    const { iconUrl, tint, pill = false, press, expanded = false, bar: foot, end } = options;
    const { sidePad, iconSize, gap } = pill ? PILL : look.chip;
    const height = pill ? look.control : look.chip.height;
    const color: UiColor | undefined = tint === undefined ? undefined : tintOf(look, tint);
    const border = expanded ? tone.gold : color ? fainter(color, 0.5) : tone.line;
    const ground = pill
      ? { ...look.panel.face, radius: radius.control }
      : { fill: color ? fainter(color, 0.14) : look.chip.fill, borderWidth: 1, radius: radius.chip };
    const inside = row(
      [
        iconUrl && image(iconUrl, iconSize),
        text(word, pill ? type.strong : type.label, color ?? tone.ink, { shrink: true, lines: 1 }),
        end,
      ],
      { gap, height, pad: [0, sidePad, 0, sidePad], align: "center" },
    );
    const outside = {
      paint: { ...ground, border },
      hover: press && !expanded ? { border: tone.lineStrong } : undefined,
      element: elementOf(options),
    };
    if (!foot) return { ...inside, ...outside };
    const line = bar({ ...foot, height: BAR_HEIGHT, grow: 1 });
    return row(
      [
        stack([inside, row([line], { grow: 1, height: BAR_HEIGHT, pad: [0, radius.control, 0, radius.control] })], {
          height,
          align: "end",
          shrink: true,
        }),
      ],
      {
        height,
        ...outside,
      },
    );
  };
};
