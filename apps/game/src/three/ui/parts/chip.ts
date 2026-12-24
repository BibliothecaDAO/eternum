import { FINGER_PRESS, tintOf, type UiLook, type UiTint } from "../ui-look";
import { image, row, stack, text, type UiBox, type UiColor, type UiElement, type UiNode } from "../ui-node";
import { barOf, type BarOptions } from "./bar";

export interface ChipOptions {
  iconUrl?: string;
  start?: UiNode;
  label?: string;
  tint?: UiTint;
  edge?: UiTint;
  pill?: boolean;
  height?: number;
  joined?: boolean;
  press?: () => void;
  expanded?: boolean;
  chosen?: boolean;
  disabled?: boolean;
  tip?: UiElement["tip"];
  bar?: Pick<BarOptions, "value" | "max" | "tint">;
  end?: UiNode;
  attributes?: UiElement["attributes"];
}

const PILL = { sidePad: 12, iconSize: 20, gap: 8 } as const;
const BAR_HEIGHT = 3;
const FAINT = 0.6;

export const chipOf = (look: UiLook) => {
  const { tone, type, radius } = look;
  const bar = barOf(look);

  const elementOf = ({ label, tip, press, expanded, disabled, attributes }: ChipOptions): UiElement | undefined => {
    const opens = expanded === undefined ? undefined : { "aria-expanded": String(expanded) };
    if (disabled) return { tag: "button", label, tip, attributes: { ...opens, ...attributes, disabled: "" } };
    if (press) return { tag: "button", label, press, tip, attributes: { ...opens, ...attributes } };
    if (label === undefined && tip === undefined) return undefined;
    return { tag: "span", label, tip, attributes: { ...(label !== undefined && { role: "img" }), ...attributes } };
  };

  return (word: string, options: ChipOptions = {}): UiBox => {
    const { iconUrl, start, edge, tint, pill = false, joined = false, press, bar: foot, end } = options;
    const { expanded = false, chosen = expanded, disabled = false } = options;
    const { sidePad, iconSize, gap } = pill ? PILL : look.chip;
    const height = options.height ?? (pill ? look.control : look.chip.height);
    const color: UiColor | undefined = tint === undefined ? undefined : tintOf(look, tint);
    const pressable = press !== undefined || disabled;
    const face = joined ? look.bare : pressable ? look.surface.secondary : pill ? look.surface.tag : look.bare;
    const besidePlate = pill || pressable || joined ? sidePad : 0;
    const inside = row(
      [
        start ?? (iconUrl && image(iconUrl, iconSize, { opacity: disabled ? FAINT : 1 })),
        word !== "" && text(word, pill ? type.strong : type.label, color ?? tone.ink, { shrink: true, lines: 1 }),
        end,
      ],
      { gap, height, pad: [0, besidePlate, 0, besidePlate], align: "center" },
    );
    const outside = {
      leastPress: press && FINGER_PRESS,
      paint: {
        ...(disabled ? face.off : chosen ? face.chosen : face.rest),
        ...(edge && { border: tintOf(look, edge), borderWidth: 1 }),
      },
      hover: press && !chosen && !disabled ? face.hover : undefined,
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
