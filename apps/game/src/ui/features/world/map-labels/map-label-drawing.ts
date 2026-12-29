import type { GameModeId } from "@/config/game-modes";
import { hudLayoutNow } from "@/hooks/helpers/use-compact-hud";
import { matchLook } from "@/three/game-ui/match-look";
import { isSeasonEnding, useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import type { LabelView, MapLabelDrawing } from "@/three/map-plates/map-plate-layer";
import type { HudLook } from "@/three/ui/hud-look";
import { cssOf, kitOf, MAP_DISC_SIZE as DISC } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { textLines } from "@/three/ui/ui-type";
import type { UiTint } from "@/three/ui/ui-look";
import { STAMINA_SEGMENT } from "@/tokens";
import { beastMeaning } from "@/ui/design-system/domain-icon-meaning";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { rankedLine } from "@/ui/features/frontier/army/army-parts";
import type { OrderTip } from "@/ui/features/frontier/hud/order-tip";
import type { CombatMarkLook } from "@/ui/features/frontier/sites/combat-mark";
import { hudModeOf } from "@/ui/layouts/hud-for";
import { formatAmount, formatExact } from "@bibliothecadao/types";

import {
  type MapPlate,
  plateTint,
  standsAtFeet,
  plateTroopMeaning,
  type PlateTroops,
} from "@/three/map-plates/map-plate-model";
import { plateRows, type PlateSegment } from "@/three/map-plates/map-plate-rows";
import { orderLineFace } from "./order-line-drawing";
import { combatOfStack, type TokenReading, tokenReading, tokenWords } from "./token-reading";

const MARK = 18;
const COMBAT = { size: 20, right: 5, down: -1 } as const;
const STACK_COMBAT = { size: 14, icon: 10, out: 4 } as const;
const STRIP_HEIGHT = 24;
const STRIP_OVERLAP = 2;
const STAMINA_HEIGHT = 6;
const STAMINA_INSET = 4;
const STAMINA_LEAST = 36;
const ROW_HEIGHT = 24;
const ROW_GAP = 6;
const PAINTING = 20;
const TAG_SIGN = 14;

const plateSide = ({ relation, watched }: MapPlate): "own" | "ally" | "foe" | undefined => {
  if (watched) return undefined;
  return relation === "own" || relation === "ally" ? relation : "foe";
};

interface MapDrawing extends MapLabelDrawing {
  orderLine(tip: OrderTip): UiBox;
}

export const mapLabelDrawing = (gameMode: GameModeId): MapDrawing => {
  const look = () => matchLook(hudModeOf(gameMode), hudLayoutNow() !== "desktop");
  return {
    rest: gameMode === "frontier" ? "model" : "token",
    style: kitOf(look()).viewStyle,
    faceOf: (plate, view, selected, attackable) => labelFace(look(), plate, view, selected, attackable),
    orderLine: (tip) => orderLineFace(look(), tip),
    isHidden: () => isSeasonEnding(useSeasonEndingStore.getState().phase),
    hasDetailsOpen: () => useUIStore.getState().detailsOpen,
  };
};

const labelFace = (look: HudLook, plate: MapPlate, view: LabelView, selected: boolean, attackable = false): UiBox => {
  const face = FACES[view](look, plate, selected, attackable);
  const isOpen = view === "open";
  const reading = tokenReading(plate);
  return {
    ...face,
    element: {
      tag: "div",
      label: isOpen ? undefined : tokenWords(plate, reading),
      attributes: {
        "data-label-face": isOpen || view === "model" ? view : "token",
        ...(reading.strength && { "data-strength": formatExact(reading.strength.count) }),
        "data-tint": cssOf(plateTint(plate)),
        ...(!isOpen && { role: "img" }),
      },
    },
  };
};

const tokenCombat = (look: HudLook, { label, icon }: CombatMarkLook): UiBox => ({
  ...kitOf(look).mark({ size: COMBAT.size, iconUrl: iconUrl(icon), label }),
  offset: [DISC / 2 + COMBAT.right, DISC / 2 + COMBAT.down],
  element: { tag: "span", attributes: { "data-combat-mark": label } },
});

const stackCombat = (look: HudLook, { label, icon }: CombatMarkLook, tint: UiColor): UiBox => {
  const { size, icon: painting, out } = STACK_COMBAT;
  const at = PAINTING - size + out;
  return {
    ...kitOf(look).mapLabel.tag([image(iconUrl(icon), painting)], {
      tint,
      height: size,
      sidePad: (size - painting) / 2,
    }),
    offset: [at, at],
    element: { tag: "span", attributes: { "data-combat-mark": label } },
  };
};

const staminaLine = (
  look: HudLook,
  { current, max }: StaminaBar,
  tint: UiColor,
  width?: number,
  height = STAMINA_HEIGHT,
): UiBox =>
  kitOf(look).bar({
    label: words.staminaLabel(current, max),
    value: current,
    max,
    segment: STAMINA_SEGMENT,
    height,
    tint,
    track: "well",
    width,
    grow: 1,
  });

const tierWord = (look: HudLook, tier: PlateTroops["tier"]): UiBox | false =>
  tier !== null &&
  kitOf(look).badge({ word: `T${tier}`, label: `T${tier}`, tint: look.rarity[tier], face: "outlined" });

const countOf = (look: HudLook, count: number, style: "strong" | "labelStrong"): UiNode =>
  text(formatExact(count), look.type[style], look.tone.ink, {
    element: { tag: "span", attributes: { "data-count": "" } },
  });

const tokenCorners = (look: HudLook, reading: TokenReading, tint: UiColor): readonly (UiNode | false | null)[] => {
  const { mapLabel } = kitOf(look);
  const { mark, combat, distance, crest } = reading;
  return [
    mark && { ...mapLabel.seat(mark.letter, tint, mark.ink), offset: [-6, -6] },
    combat && tokenCombat(look, combat),
    distance !== null && {
      ...mapLabel.tag([text(formatExact(distance), look.type.label, look.tone.ink)], {
        tint,
        height: MARK,
        sidePad: 6,
      }),
      offset: [-8, -8],
      element: { tag: "span", attributes: { "data-distance": "" } },
    },
    crest !== null && { ...image(iconUrl(aspectMeaning(crest)), MARK), offset: [DISC - MARK + 8, -8] },
  ];
};

const countTag = (
  look: HudLook,
  reading: TokenReading,
  count: number,
  side: UiColor,
  selected: boolean,
  attackable: boolean,
  owner?: string,
): UiBox => {
  const { stamina, combat, crest } = reading;
  const badge = crest !== null && kitOf(look).mapLabel.crest(iconUrl(aspectMeaning(crest)), look.aspect[crest]);
  const name =
    owner &&
    row([badge, text(textLines(owner, look.type.labelStrong, 60, 1)[0]!, look.type.labelStrong, side)], {
      gap: 4,
      align: "center",
      justify: "center",
    });
  return kitOf(look).mapLabel.count(
    [
      owner ? image(iconUrl(reading.icon), TAG_SIGN) : badge,
      attackable
        ? kitOf(look).mapLabel.crest(iconUrl("attack"), side)
        : combat &&
          row([image(iconUrl(combat.icon), TAG_SIGN)], {
            element: { tag: "span", attributes: { "data-combat-mark": combat.label } },
          }),
      countOf(look, count, "labelStrong"),
    ],
    {
      tint: selected ? "bright" : side,
      above: name || null,
      under: stamina && staminaLine(look, stamina, look.tone.good),
    },
  );
};

const tokenFace = (look: HudLook, plate: MapPlate, selected: boolean, attackable = false, owner?: string): UiBox => {
  const { mapLabel } = kitOf(look);
  const reading = tokenReading(plate);
  if (standsAtFeet(plate) && reading.strength)
    return countTag(look, reading, reading.strength.count, plateTint(plate), selected, attackable, owner);
  const { icon, strength, stamina, undefended } = reading;
  const tint = plateTint(plate);
  const side = plateSide(plate);
  const disc = mapLabel.disc({
    side,
    iconUrl: iconUrl(icon),
    tint,
    selected,
    dashed: undefended,
    corners: tokenCorners(look, reading, tint),
  });
  const strip =
    strength &&
    mapLabel.tag([tierWord(look, strength.tier), countOf(look, strength.count, "labelStrong")], {
      side,
      tint,
      height: STRIP_HEIGHT,
      plate: plate.watched?.seat === null ? "dark" : "washed",
      sidePad: 7,
    });
  return column(
    [
      row([strip ? { ...disc, height: DISC - STRIP_OVERLAP } : disc], { justify: "center" }),
      strip && row([strip], { justify: "center" }),
      stamina && row([staminaLine(look, stamina, tint)], { pad: [2, STAMINA_INSET, 0, STAMINA_INSET] }),
    ],
    {},
  );
};

const countTint = (plate: MapPlate, selected: boolean): UiTint => (selected ? "bright" : plateTint(plate));

const numberFace = (look: HudLook, plate: MapPlate, selected: boolean): UiBox => {
  const { strength, stamina } = tokenReading(plate);
  if (!strength) return tokenFace(look, plate, selected);
  return column(
    [
      kitOf(look).mapLabel.bareCount(formatAmount(strength.count), countTint(plate, selected)),
      stamina && staminaLine(look, stamina, look.tone.good, undefined, 4),
    ],
    {},
  );
};

const dotFace = (look: HudLook, plate: MapPlate, selected: boolean): UiBox =>
  column([kitOf(look).mapLabel.sideDot(countTint(plate, selected))], {});

const openedFace = (look: HudLook, plate: MapPlate, selected: boolean): UiBox => {
  const tint = plateTint(plate);
  const rows = plateRows(plate).map((segments) =>
    row(
      segments.map((segment) => segmentNode(look, segment, tint)),
      {
        height: ROW_HEIGHT,
        gap: ROW_GAP,
        align: "center",
        element: { tag: "div", attributes: { "data-label-row": "" } },
      },
    ),
  );
  return kitOf(look).mapLabel.opened(rows, { tint, height: rows.length * ROW_HEIGHT, selected });
};

const segmentNode = (look: HudLook, segment: PlateSegment, tint: UiColor): UiNode => {
  const { type, tone } = look;
  const { mapLabel, rule } = kitOf(look);
  switch (segment.kind) {
    case "owner":
    case "team":
      return mapLabel.name(segment.text, tint);
    case "title":
      return mapLabel.name(segment.text, "accent");
    case "word":
      return mapLabel.name(segment.text, "ink");
    case "label":
    case "cue":
      return text(segment.text, type.body, tone.muted);
    case "ranked":
      return rankedLine(look, segment.words, type.body, tone.muted);
    case "next":
      return row([text("›", type.strong, tone.muted)], { pad: [0, 2, 0, 2] });
    case "divider":
      return rule({ height: 14 });
    case "stamina":
      return row(
        [
          staminaLine(look, segment, tint, STAMINA_LEAST),
          text(words.staminaReading(segment.current, segment.max), type.body, tone.muted),
        ],
        {
          grow: 1,
          gap: ROW_GAP,
          align: "center",
          element: {
            tag: "div",
            label: words.staminaLabel(segment.current, segment.max),
            attributes: { role: "group", "data-label-stamina": "" },
          },
        },
      );
    case "troops":
      return troopsNode(look, segment.troops, tint);
  }
};

const troopsNode = (look: HudLook, troops: PlateTroops, tint: UiColor): UiBox => {
  const painting = iconUrl(troops.beast ? beastMeaning(troops.beast) : plateTroopMeaning(troops));
  const { stamina } = troops;
  const reading = row(
    [
      stack([image(painting, PAINTING), stackCombat(look, combatOfStack(troops), tint)], {
        width: PAINTING,
        height: PAINTING,
      }),
      !troops.beast && tierWord(look, troops.tier),
      countOf(look, troops.count, "strong"),
    ],
    { height: ROW_HEIGHT, gap: 4, align: "center" },
  );
  return stack(
    [
      reading,
      stamina && {
        ...staminaLine(look, stamina, tint),
        element: {
          tag: "span",
          label: words.guard.guardStamina(words.staminaLabel(stamina.current, stamina.max)),
          attributes: { role: "img" },
        },
      },
    ],
    { height: ROW_HEIGHT, align: "end" },
  );
};

const FACES: Record<LabelView, (look: HudLook, plate: MapPlate, selected: boolean, attackable: boolean) => UiBox> = {
  model: () => stack([], { width: 1, height: 1 }),
  named: (look, plate, selected, attackable) => tokenFace(look, plate, selected, attackable, plate.owner),
  token: tokenFace,
  number: numberFace,
  dot: dotFace,
  open: openedFace,
};
