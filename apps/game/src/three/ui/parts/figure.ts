import type { FigureRoll } from "../figure-roll";
import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiElement, withAlpha } from "../ui-node";

interface FigureRolling {
  by: FigureRoll;
  key: string;
  amount: number;
  write: (amount: number) => string;
}

export interface FigureOptions extends Pick<UiBox, "key" | "width" | "height" | "grow"> {
  value?: string;
  caption?: string;
  iconUrl?: string;
  tint?: UiTint;
  captionTint?: UiTint;
  layout?: "stacked" | "beside" | "inline";
  align?: "start" | "center";
  size?: "small" | "regular" | "large";
  well?: boolean;
  roll?: FigureRolling;
  label?: string;
  tip?: UiElement["tip"];
  press?: () => void;
  expanded?: boolean;
  attributes?: UiElement["attributes"];
}

const SIZES = {
  small: {
    valueRole: "strong",
    captionRole: "badge",
    icon: { stacked: 30, beside: 28, inline: 18 },
    iconGap: { stacked: 2, beside: 4, inline: 4 },
    captionGap: 1,
    pad: [6, 0, 6, 0],
    stillPad: [6, 0, 6, 0],
  },
  regular: {
    valueRole: "value",
    captionRole: "label",
    icon: { stacked: 32, beside: 32, inline: 18 },
    iconGap: { stacked: 4, beside: 8, inline: 5 },
    captionGap: 2,
    pad: [12, 12, 12, 12],
    stillPad: undefined,
  },
  large: {
    valueRole: "figure",
    captionRole: "label",
    icon: { stacked: 72, beside: 44, inline: 44 },
    iconGap: { stacked: 4, beside: 12, inline: 8 },
    captionGap: 4,
    pad: [12, 12, 12, 12],
    stillPad: undefined,
  },
} as const;

const rolled = ({ by, key, amount, write }: FigureRolling): string => {
  by.aim(key, amount);
  return write(by.shown(key) ?? amount);
};

export const figureOf =
  (look: UiLook) =>
  ({
    value,
    caption,
    iconUrl,
    tint = "ink",
    captionTint = "muted",
    layout = "stacked",
    align = "center",
    size = "regular",
    well = false,
    roll,
    label,
    tip,
    press,
    expanded,
    attributes,
    ...placement
  }: FigureOptions): UiBox => {
    const { type, tone, radius } = look;
    const sizes = SIZES[size];
    const picture = iconUrl !== undefined && image(iconUrl, sizes.icon[layout]);
    const iconGap = sizes.iconGap[layout];
    const shown = roll ? rolled(roll) : value;
    const number = shown !== undefined && text(shown, type[sizes.valueRole], tintOf(look, tint));
    const words = column(
      [
        layout === "inline" ? row([picture, number], { gap: iconGap, align: "center" }) : number,
        caption !== undefined &&
          text(caption, type[sizes.captionRole], tintOf(look, captionTint), {
            align: layout === "beside" ? "start" : align,
            ...(size === "small" && { lines: 1, shrink: true }),
          }),
      ],
      { gap: sizes.captionGap, align: layout === "beside" ? "start" : align, shrink: true },
    );
    const framed = well || press !== undefined;
    return (layout === "beside" ? row : column)([layout !== "inline" && picture, words], {
      ...placement,
      gap: iconGap,
      pad: framed ? sizes.pad : sizes.stillPad,
      align: layout === "beside" ? "center" : align,
      justify: layout === "beside" ? align : well ? "start" : "center",
      paint: framed
        ? {
            fill: expanded ? look.hover : well ? tone.well : withAlpha(look.hover, 0),
            border: expanded ? tone.bright : withAlpha(tone.line, well ? tone.line[3] : 0),
            borderWidth: expanded ? 1.5 : 1,
            radius: radius.control,
          }
        : undefined,
      hover: press && { fill: look.hover },
      element: elementOf({ label, tip, press, expanded, attributes }),
    });
  };

const elementOf = ({
  label,
  tip,
  press,
  expanded,
  attributes,
}: Pick<FigureOptions, "label" | "tip" | "press" | "expanded" | "attributes">): UiElement | undefined => {
  if (press)
    return {
      tag: "button",
      label,
      tip,
      press,
      attributes: { ...attributes, ...(expanded !== undefined && { "aria-expanded": String(expanded) }) },
    };
  if (label === undefined && tip === undefined && attributes === undefined) return undefined;
  return { tag: "span", label, tip, attributes: { ...attributes, ...(label !== undefined && { role: "img" }) } };
};
