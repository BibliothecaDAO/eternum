import { LEAST_TITLE, tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode, unseen, withAlpha } from "../ui-node";
import { nameOverThingOf, type NameOverThingOptions } from "./name-over-thing";
import { namePlateOf, type NamePlateOptions } from "./name-plate";
import { LEAST, wholeNameOf, type WholeNameOptions } from "./whole-name";

type NameState = { state?: "known" } | { state: "waiting" | "unavailable"; stateLabel: string };

export type NameOptions = Pick<UiBox, "key" | "grow"> &
  NameState & {
    name: string;
    own?: boolean;
    tint?: UiTint;
    portraitUrl?: string | null;
    seal?: { iconUrl: string; label: string };
    crest?: { iconUrl: string; name: string; wordless?: boolean };
    size?: "small" | "regular" | "place" | "large";
    href?: string;
    press?: () => void;
  };

type Portrait = (url: string | null, own: boolean, size?: number) => UiNode;

const SIZES = {
  small: { name: "labelStrong", portrait: 20, icon: 16, gap: 6 },
  regular: { name: "strong", portrait: 28, icon: 16, gap: 8 },
  place: { name: "place", portrait: 28, icon: 20, gap: 4 },
  large: { name: "title", portrait: 40, icon: 20, gap: 10 },
} as const;
const WAITING_EMS = { across: 3.5, down: 0.75 } as const;

export const nameOf =
  (look: UiLook, portrait: Portrait) =>
  (options: NameOptions | NamePlateOptions | NameOverThingOptions | WholeNameOptions): UiBox => {
    if ("plate" in options) return namePlateOf(look)(options);
    if ("overThing" in options) return nameOverThingOf(look)(options);
    if ("room" in options) return wholeNameOf(look)(options);
    return nameRow(look, portrait, options);
  };

const nameRow = (look: UiLook, portrait: Portrait, options: NameOptions): UiBox => {
  const { key, grow, own = false, portraitUrl, seal, crest, size = "regular", press, href } = options;
  const { portrait: face, icon, gap } = SIZES[size];
  const isKnown = options.state === undefined || options.state === "known";
  return row(
    [
      portraitUrl !== undefined && portrait(isKnown ? portraitUrl : null, own, face),
      writtenName(look, options),
      isKnown &&
        seal && {
          ...image(seal.iconUrl, icon),
          element: { tag: "span", label: seal.label, attributes: { role: "img", "data-seal-holder": "" } },
        },
      crest && crestOf(look, crest, icon),
    ],
    {
      key,
      grow,
      gap,
      align: "center",
      shrink: true,
      paint: press && { fill: withAlpha(look.hover, 0), radius: look.radius.control },
      hover: press && { fill: look.hover },
      element: press && { tag: href === undefined ? "button" : "a", href, press },
    },
  );
};

const writtenName = (look: UiLook, options: NameOptions): UiNode => {
  const { name, tint = "ink", size = "regular" } = options;
  const style = look.type[SIZES[size].name];
  const written = {
    lines: 1,
    leastSize: size === "large" ? LEAST_TITLE : LEAST,
    shrink: true,
    writtenByPlayer: true,
  };
  if (options.state === "waiting") {
    const height = Math.round(style.size * WAITING_EMS.down);
    return column([], {
      width: Math.round(style.size * WAITING_EMS.across),
      height,
      paint: { fill: look.tone.raised, radius: height / 2 },
      element: { tag: "span", label: options.stateLabel, attributes: { role: "img", "aria-busy": "true" } },
    });
  }
  if (options.state === "unavailable")
    return text(name, style, look.tone.muted, {
      ...written,
      element: { tag: "span", attributes: { title: options.stateLabel } },
    });
  return text(name, style, tintOf(look, tint), written);
};

const crestOf = ({ type, tone }: UiLook, crest: NonNullable<NameOptions["crest"]>, size: number): UiBox =>
  row(
    [
      image(crest.iconUrl, size),
      crest.wordless ? unseen(crest.name, type.label) : text(crest.name, type.label, tone.muted, { lines: 1 }),
    ],
    { gap: 4, align: "center" },
  );
