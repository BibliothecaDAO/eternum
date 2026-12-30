import type { AspectId } from "@bibliothecadao/types";
import type { UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiColor, type UiNode } from "../ui-node";

const FULL = { disk: 50, rim: 3, inset: 7, badge: 26, mark: 19, crest: 23, count: 24, gap: 2, dot: 6 };
const SMALL = { disk: 29, rim: 2, inset: 5, badge: 17, mark: 12, crest: 16, count: 16, gap: 1, dot: 4 };
type Sizes = typeof FULL;

interface MapFace {
  iconUrl: string;
  total: string;
  tint: UiColor;
  compact?: boolean;
  highlighted?: boolean;
  distance?: UiBox | null;
}

interface MapUnit extends MapFace {
  combat: { iconUrl: string; label: string };
  crest?: { iconUrl: string; aspect: AspectId };
  meter?: UiBox | null;
}

interface MapGarrison extends MapFace {
  guards: number;
  faction?: { aspect: AspectId; name: string };
}

export const mapFacesOf = (look: UiLook) => ({
  unit: (unit: MapUnit) => {
    const { total, tint, compact, combat, crest, meter } = unit;
    const sizes = compact ? SMALL : FULL;
    const { count, gap } = sizes;
    const face = diskOf(look, unit, sizes);
    const under = meter
      ? column([meter], { pad: [1, 1, 1, 1], paint: { fill: look.tone.dark, radius: 3 } })
      : row([], { height: 3, paint: { fill: tint, radius: 2 } });
    return row(
      [unitFace(look, sizes, face, combat, crest), column([figure(look, total, count, true), under], { gap })],
      { align: "center", gap: gap + 1 },
    );
  },
  garrison: (site: MapGarrison) => {
    const { total, tint, compact, guards, faction } = site;
    const sizes = compact ? SMALL : FULL;
    const face = diskOf(look, site, sizes);
    return garrison(look, sizes, face, tint, total, guards, faction);
  },
});

const diskOf = (look: UiLook, { iconUrl, tint, highlighted, distance }: MapFace, { disk, rim }: Sizes): UiBox => {
  const { tone } = look;
  return stack(
    [image(iconUrl, disk - 2 * rim, { offset: [rim, rim], radius: disk / 2 - rim, bright: 1.04 }), distance],
    {
      width: disk,
      height: disk,
      paint: {
        fill: tone.raised,
        fillTo: tone.dark,
        border: tint,
        borderWidth: rim,
        radius: disk / 2,
        glow: { radius: highlighted ? 7 : 3, color: highlighted ? tone.bright : tone.dark },
      },
    },
  );
};

const unitFace = (
  look: UiLook,
  { disk, inset, badge, mark, crest }: Sizes,
  face: UiBox,
  combat: MapUnit["combat"],
  team: MapUnit["crest"],
): UiBox => {
  const corner = disk - badge + inset;
  return stack(
    [
      face,
      row([image(combat.iconUrl, mark)], {
        width: badge,
        height: badge,
        align: "center",
        justify: "center",
        offset: [corner, corner],
        paint: { fill: look.tone.dark, radius: badge / 2, border: look.tone.gold, borderWidth: 1.5 },
        element: { tag: "span", attributes: { "data-combat-mark": combat.label } },
      }),
      team &&
        row([image(team.iconUrl, crest - 2)], {
          width: crest,
          height: crest,
          align: "center",
          justify: "center",
          offset: [-inset, 1 - inset],
          paint: { fill: look.aspect[team.aspect], radius: crest / 2 },
          element: { tag: "span", attributes: { "data-aspect-badge": String(team.aspect) } },
        }),
    ],
    { width: disk + inset, height: disk + inset - 1 },
  );
};

const centered = (node: UiNode) => row([node], { justify: "center" });

const figure = (look: UiLook, amount: string, size: number, outlined: boolean) =>
  centered(
    text(
      amount,
      {
        ...look.type.strong,
        size,
        line: size + 2,
        glow: outlined
          ? [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => ({ x: x * 2, y: y * 2, radius: 1, color: look.tone.dark })))
          : undefined,
      },
      look.tone.ink,
      { lines: 1, element: { tag: "span", attributes: { "data-count": "" } } },
    ),
  );

const garrison = (
  look: UiLook,
  sizes: Sizes,
  face: UiBox,
  tint: UiColor,
  total: string,
  guards: number,
  faction: MapGarrison["faction"],
): UiBox => {
  const { disk, dot, rim, gap } = sizes;
  const small = sizes === SMALL;
  const size = small ? 10 : 14;
  const name =
    faction &&
    centered(
      text(faction.name, { ...look.type.strong, size, line: size + 2 }, look.aspect[faction.aspect], { lines: 1 }),
    );
  const pins = Array.from({ length: guards }, () =>
    stack([], { width: dot, height: dot, paint: { fill: tint, radius: dot / 2 } }),
  );
  const tag = column(
    [
      name,
      figure(look, total, small ? 15 : 21, false),
      row(pins, {
        gap: gap + 2,
        justify: "center",
        element: { tag: "span", attributes: { "data-guards-held": String(pins.length) } },
      }),
    ],
    {
      gap,
      pad: small ? [1, 5, 3, 5] : [3, 9, 5, 9],
      paint: { fill: look.tone.dark, border: tint, borderWidth: rim - 1, radius: 8 },
    },
  );
  return column([centered(stack([face], { width: disk, height: disk - 4 * gap })), centered(tag)], {});
};
