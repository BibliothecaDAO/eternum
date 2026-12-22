import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { image, row, stack, text, type UiBox, type UiColor, type UiElement, type UiNode } from "../ui-node";
import { barOf, type BarOptions } from "./bar";

export interface ChipOptions {
  iconUrl?: string;
  start?: UiNode;
  label?: string;
  tint?: UiTint;
  edge?: UiTint;
  pill?: boolean;
  press?: () => void;
  expanded?: boolean;
  tip?: UiElement["tip"];
  bar?: Pick<BarOptions, "value" | "max" | "tint">;
  end?: UiNode;
  attributes?: UiElement["attributes"];
}

const PILL = { sidePad: 12, iconSize: 20, gap: 8 } as const;
const BAR_HEIGHT = 3;

export const chipOf = (look: UiLook) => {
  const { tone, type, radius } = look;
  const bar = barOf(look);

  const elementOf = ({ label, tip, press, expanded, attributes }: ChipOptions): UiElement | undefined => {
    const opens = expanded === undefined ? undefined : { "aria-expanded": String(expanded) };
    if (press) return { tag: "button", label, press, tip, attributes: { ...opens, ...attributes } };
    if (label === undefined && tip === undefined) return undefined;
    return { tag: "span", label, tip, attributes: { ...(label !== undefined && { role: "img" }), ...attributes } };
  };

  return (word: string, options: ChipOptions = {}): UiBox => {
    const { iconUrl, start, edge, tint, pill = false, press, expanded = false, bar: foot, end } = options;
    const { sidePad, iconSize, gap } = pill ? PILL : look.chip;
    const height = pill ? look.control : look.chip.height;
    const color: UiColor | undefined = tint === undefined ? undefined : tintOf(look, tint);
    const face = pill ? look.surface.secondary : look.surface.tag;
    const inside = row(
      [
        start ?? (iconUrl && image(iconUrl, iconSize)),
        word !== "" && text(word, pill ? type.strong : type.label, color ?? tone.ink, { shrink: true, lines: 1 }),
        end,
      ],
      { gap, height, pad: [0, sidePad, 0, sidePad], align: "center" },
    );
    const outside = {
      paint: { ...(expanded ? face.chosen : face.rest), ...(edge && { border: tintOf(look, edge), borderWidth: 1 }) },
      hover: press && !expanded ? face.hover : undefined,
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
