import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { GhostFigure } from "@/three/managers/building-ghost";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode, type UiTextStyle } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import type { Price } from "@/ui/design-system/kit/price-faces";
import type { Wait } from "@/ui/design-system/kit/reasons";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { type RankedWords, rankedText, words } from "@/ui/design-system/kit/words";
import { formatShortDuration, rankName } from "@bibliothecadao/types";

import { type BaneCut, cutFigure } from "../frame/bane-cut";
import { pricesOf } from "../sites/site-card-screen";
import { verbFoot } from "../verb-foot";
import type { BuildGroup } from "./build-options";
import { tastesRow } from "./place-lines";
import type { PlaceTastes } from "./place-gain";

export interface BuildTile {
  key: string;
  group: BuildGroup;
  opensAt: number;
  icon: IconMeaning;
  name: string;
  does: RankedWords;
  makes?: { icon: IconMeaning; rate: string };
  adds?: string;
  standing:
    | {
        kind: "price";
        prices: readonly (Price & { short: boolean })[];
        raised?: string;
        short?: { of: Price["of"]; wait: Wait | undefined };
      }
    | { kind: "level"; level: number; prices: readonly Price[] };
}

export interface PlotLines {
  figures: readonly GhostFigure[];
  tastes?: PlaceTastes;
}

export interface BuildScreen {
  tiles: readonly BuildTile[];
  chosen: string | undefined;
  plots?: { used: number; total: number };
  bane: BaneCut | null;
  refusal: Refusal | undefined;
  sending: boolean;
  onChoose: (key: string) => void;
  folded?: boolean;
  onUnfold?: () => void;
  here?: PlotLines;
  onTurn?: () => void;
  onBuild: () => void;
  onClose: () => void;
}

type BuildShape = { across: number; cards: number; gap: number };

const GROUP_ICONS = { economy: "wheat", army: "barracks", places: "storehouse" } as const satisfies Record<
  BuildGroup,
  IconMeaning
>;
const GROUPS = Object.keys(GROUP_ICONS) as BuildGroup[];

const PHONE_SHAPE: BuildShape = { across: 3, cards: 1, gap: 6 };
const DESKTOP_SHAPE: BuildShape = { across: 1, cards: 3, gap: 8 };
const PICTURE = { phone: 56, desktop: 48 } as const;
const SMALL_ICON = 16;
const PHONE_HEAD = 32;

export const buildScreen = (view: BuildScreen, space: FrameSpace): UiBox => {
  const chosen = view.tiles.find(({ key }) => key === view.chosen);
  return chosen && view.folded && space.look.phone
    ? placingStrip(chosen, view, space)
    : buildingList(chosen, view, space);
};

const placingStrip = (chosen: BuildTile, view: BuildScreen, { look, width, height }: FrameSpace): UiBox => {
  const { note, actions } = buildFoot(chosen, view, look);
  const unfold = view.onUnfold && kitOf(look).button(words.places.allBuildings, view.onUnfold, { size: "small" });
  return kitOf(look).frame({
    title: chosen.name,
    label: words.build,
    cue: [gainOf(chosen, view, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.onClose },
    width,
    maxHeight: height,
    attributes: { "data-build-sheet": "", "data-build-placing": "" },
    body: [],
    note: column(
      [
        row([note, view.here?.tastes && tastesRow(view.here.tastes, look)], { gap: 12, align: "center", wrap: true }),
        row([unfold, column([], { grow: 1 }), ...actions], { gap: 8, align: "center" }),
      ],
      { gap: 6, element: { tag: "div", attributes: { "data-build-chosen": "" } } },
    ),
  });
};

const buildingList = (chosen: BuildTile | undefined, view: BuildScreen, { look, width, height }: FrameSpace): UiBox => {
  const foot = chosen && buildFoot(chosen, view, look);
  const [, right, , left] = look.window.bodyPad;
  return kitOf(look).frame({
    title: words.build,
    cue: view.plots && [plotsHeld(view.plots, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.onClose },
    width,
    maxHeight: height,
    attributes: { "data-build-sheet": "" },
    body: [buildGroups(view, width - left - right, look)],
    note: chosen && foot && chosenNote(chosen, foot.note, view, look),
    actions: foot?.actions,
  });
};

const plotsHeld = ({ used, total }: NonNullable<BuildScreen["plots"]>, look: HudLook): UiBox =>
  kitOf(look).chip(`${used} / ${total}`, { iconUrl: iconUrl("hexagon"), tip: words.plotsUsed(used, total) });

const buildGroups = (view: BuildScreen, width: number, look: HudLook): UiBox => {
  const shape = look.phone ? PHONE_SHAPE : DESKTOP_SHAPE;
  const groups = GROUPS.map((group) => ({ group, tiles: tilesIn(view.tiles, group) }));
  const shown = groups.filter(({ tiles }) => tiles.length > 0);
  return kitOf(look).cardGrid(
    shown.map(({ group, tiles }) => {
      const inner = (width - shape.gap * (shape.across - 1)) / shape.across;
      return buildGroup(group, tiles, view, inner, shape, look);
    }),
    { width, across: shape.across, gap: shape.gap },
  );
};

const tilesIn = (tiles: readonly BuildTile[], group: BuildGroup): BuildTile[] =>
  tiles.filter((tile) => tile.group === group).toSorted((one, other) => one.opensAt - other.opensAt);

const buildGroup = (
  group: BuildGroup,
  tiles: readonly BuildTile[],
  view: BuildScreen,
  width: number,
  shape: BuildShape,
  look: HudLook,
): UiBox => {
  const word = words.buildGroups[group];
  return column(
    [
      groupHead(group, look),
      kitOf(look).cardGrid(
        tiles.map((tile) => buildCard(tile, view, look)),
        { width, across: shape.cards, gap: shape.gap },
      ),
    ],
    { gap: 4, element: { tag: "section", label: word, attributes: { "data-build-group": group } } },
  );
};

const groupHead = (group: BuildGroup, { type, tone, phone }: HudLook): UiBox => {
  const word = text(words.buildGroups[group], phone ? type.labelStrong : type.caps, tone.gold, {
    align: phone ? "center" : "start",
    shrink: true,
  });
  return row([image(iconUrl(GROUP_ICONS[group]), SMALL_ICON), word], {
    gap: 6,
    align: "center",
    justify: phone ? "center" : "start",
    height: phone ? PHONE_HEAD : undefined,
  });
};

const buildCard = (tile: BuildTile, view: BuildScreen, look: HudLook): UiBox => {
  const { key, name, icon, standing, does, makes, adds } = tile;
  const locked = standing.kind === "level";
  const card = kitOf(look).card({
    key,
    title: name,
    pictureUrl: iconUrl(icon),
    pictureSize: PICTURE[look.phone ? "phone" : "desktop"],
    corner: locked ? image(iconUrl("lock"), SMALL_ICON) : undefined,
    chosen: key === view.chosen,
    state: isOutOfReach(tile) ? "locked" : "plain",
    press: () => view.onChoose(key),
    attributes: { "data-build-card": name, ...(isOutOfReach(tile) && { "data-locked": "" }) },
    foot: column(
      [
        locked && needsRank(standing.level, look),
        !locked && makes && madeRate(makes, view.bane, look.type.label, look),
        !locked && adds && text(adds, look.type.label, look.tone.good, { align: "center", shrink: true }),
        cardPrice(standing, look),
      ],
      { gap: 2, align: "center" },
    ),
  });
  const showWhen = key === view.chosen ? key : undefined;
  return { ...card, element: { ...card.element!, tip: `${name}: ${rankedText(does)}`, showWhen } };
};

const isOutOfReach = ({ standing }: BuildTile): boolean => standing.kind === "level" || standing.short !== undefined;

const needsRank = (level: number, { type, tone }: HudLook): UiNode =>
  text(words.requiresRank(rankName(level)), type.badge, tone.muted, {
    align: "center",
    element: { tag: "span", attributes: { "data-build-needs": "" } },
  });

const cardPrice = (standing: BuildTile["standing"], look: HudLook): UiBox =>
  column(
    [
      row(
        [
          pricesOf(standing.prices, look, { wraps: true }),
          standing.kind === "price" && standing.raised !== undefined && raisedMark(standing.raised, look),
        ],
        { gap: 4, align: "center" },
      ),
      standing.kind === "price" && typeof standing.short?.wait === "number" && waitFor(standing.short.wait, look),
    ],
    { align: "center", element: { tag: "span", attributes: { "data-build-price": "" } } },
  );

const waitFor = (seconds: number, { type, tone }: HudLook): UiBox =>
  row([image(iconUrl("hourglass"), 12), text(formatShortDuration(seconds), type.badge, tone.muted, { shrink: true })], {
    gap: 2,
    align: "center",
  });

const madeRate = (
  { icon, rate }: NonNullable<BuildTile["makes"]>,
  bane: BaneCut | null,
  style: UiTextStyle,
  look: HudLook,
): UiBox =>
  row(
    [
      bane ? cutFigure(look, rate, style, bane) : text(rate, style, look.tone.good, { lines: 1 }),
      image(iconUrl(icon), SMALL_ICON),
    ],
    { gap: 2, align: "center" },
  );

const chosenNote = (tile: BuildTile, costOrRefusal: UiBox, view: BuildScreen, look: HudLook): UiBox =>
  column(
    [
      text(tile.name, look.type.strong, look.tone.ink),
      gainOf(tile, view, look),
      view.here?.tastes && tastesRow(view.here.tastes, look),
      costOrRefusal,
    ],
    { gap: 4, grow: 1, element: { tag: "div", attributes: { "data-build-chosen": "" } } },
  );

const gainOf = (tile: BuildTile, { bane, here }: Pick<BuildScreen, "bane" | "here">, look: HudLook): UiBox => {
  if (here && here.figures.length > 0) return figuresRow(here.figures, tile.makes ? bane : null, look);
  if (here?.tastes)
    return row([
      text(words.places.givesNone, look.type.label, look.tone.warn, {
        shrink: true,
        element: { tag: "span", attributes: { "data-build-here": "" } },
      }),
    ]);
  return whatItDoes(tile, bane, look);
};

const figuresRow = (figures: readonly GhostFigure[], bane: BaneCut | null, look: HudLook): UiBox =>
  row(
    figures.map(({ resource, perSecond, said }, index) =>
      row(
        [
          bane && index === 0
            ? cutFigure(look, said, look.type.strong, bane)
            : text(said, look.type.strong, perSecond < 0 ? look.tone.bad : look.tone.good, { lines: 1 }),
          image(iconUrl(resourceMeaning(resource)), SMALL_ICON),
        ],
        { gap: 2, align: "center" },
      ),
    ),
    { gap: 10, align: "center", element: { tag: "span", attributes: { "data-build-does": "" } } },
  );

const raisedMark = (raised: string, { type, tone }: HudLook): UiNode =>
  row([text("↑", type.strong, tone.warn)], {
    element: { tag: "span", label: raised, tip: raised, attributes: { role: "img", "data-price-raised": "" } },
  });

const whatItDoes = ({ makes, does }: BuildTile, bane: BaneCut | null, look: HudLook): UiBox =>
  row(
    [
      makes
        ? madeRate(makes, bane, look.type.strong, look)
        : text(rankedText(does), look.type.strong, look.tone.good, { shrink: true }),
    ],
    { element: { tag: "span", attributes: { "data-build-does": "" } } },
  );

const buildFoot = ({ standing }: BuildTile, { refusal, sending, onTurn, onBuild }: BuildScreen, look: HudLook) =>
  verbFoot(
    {
      word: words.build,
      prices: standing.prices,
      refusal,
      busy: sending ? words.building : undefined,
      press: onBuild,
      beside: onTurn && { word: words.turn, icon: "refresh", press: onTurn },
    },
    look,
  );
