import type { GloryTier } from "@bibliothecadao/types";

import { insideFrame } from "../ui-faces";
import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode, unseen, withAlpha } from "../ui-node";
import { gloryFrameOf } from "./glory-frame";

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
    line?: string;
    glory?: GloryTier;
    asButton?: boolean;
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
const AS_BUTTON = { height: 52, pad: [0, 14, 0, 6] } as const;
const WAITING_EMS = { across: 3.5, down: 0.75 } as const;

export const nameOf =
  (look: UiLook, portrait: Portrait) =>
  (options: NameOptions): UiBox => {
    const full = nameRow(look, portrait, options, false);
    const canSqueeze = options.glory !== undefined && options.portraitUrl !== undefined;
    return canSqueeze ? { ...full, squeezed: nameRow(look, portrait, options, true) } : full;
  };

const nameRow = (look: UiLook, portrait: Portrait, options: NameOptions, squeezed: boolean): UiBox => {
  const { key, grow, own = false, portraitUrl, seal, crest, size = "regular", press, href, line, asButton } = options;
  const { portrait: face, icon, gap } = SIZES[size];
  const isKnown = options.state === undefined || options.state === "known";
  return row(
    [
      portraitUrl !== undefined && portrait(isKnown ? portraitUrl : null, own, face),
      line === undefined
        ? writtenName(look, options, squeezed)
        : column([writtenName(look, options, squeezed), text(line, look.type.label, look.tone.gold, { lines: 1 })], {
            shrink: true,
          }),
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
      ...(asButton && { height: AS_BUTTON.height, pad: insideFrame(0, AS_BUTTON.pad, look.ends.secondary) }),
      paint: asButton
        ? look.surface.secondary.rest
        : press && { fill: withAlpha(look.hover, 0), radius: look.radius.control },
      hover: press && (asButton ? look.surface.secondary.hover : { fill: look.hover }),
      element: press && { tag: href === undefined ? "button" : "a", href, press },
    },
  );
};

const writtenName = (look: UiLook, options: NameOptions, squeezed: boolean): UiNode => {
  const { name, tint = "ink", size = "regular" } = options;
  const style = look.type[options.line === undefined ? SIZES[size].name : SIZES.regular.name];
  const oneLine = { lines: 1, shrink: true, writtenByPlayer: true };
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
      ...oneLine,
      element: { tag: "span", attributes: { title: options.stateLabel } },
    });
  const endsWithin = squeezed ? SIZES[size].gap : undefined;
  return gloryFrameOf(look)(text(name, style, tintOf(look, tint), oneLine), options.glory, endsWithin);
};

const crestOf = ({ type, tone }: UiLook, crest: NonNullable<NameOptions["crest"]>, size: number): UiBox =>
  row(
    [
      image(crest.iconUrl, size),
      crest.wordless ? unseen(crest.name, type.label) : text(crest.name, type.label, tone.muted, { lines: 1 }),
    ],
    { gap: 4, align: "center" },
  );
