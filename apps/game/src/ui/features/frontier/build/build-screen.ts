import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { PlotFigure } from "./plot-effect";
import { heightWithin } from "@/three/ui/ui-layout";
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
import { type PlaceTastes, tastesRow } from "./place-lines";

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
  figures: readonly PlotFigure[];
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

const GROUPS = Object.keys(words.buildGroups) as BuildGroup[];
const PICTURE = 40;
const SMALL_ICON = 16;
const GROUP_GAP = 6;
const CARD_GAP = 8;

export const buildScreen = (view: BuildScreen, space: FrameSpace): UiBox => {
  const chosen = view.tiles.find(({ key }) => key === view.chosen);
  const { look, width, height } = space;
  const { frame, button } = kitOf(look);
  const placing = view.folded && chosen;
  const [, right, , left] = look.window.bodyPad;
  const head = placing
    ? { title: placing.name, banner: { eyebrow: words.buildingPanel.openPlot, artUrl: iconUrl(placing.icon) } }
    : { title: words.build, iconUrl: iconUrl("build"), cue: view.plots && [plotsHeld(view.plots, look)] };
  const unfold =
    placing && view.tiles.length > 1 && view.onUnfold
      ? button(words.places.allBuildings, view.onUnfold, { size: "small" })
      : undefined;
  return frame({
    ...head,
    label: words.build,
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.onClose },
    width,
    maxHeight: height,
    attributes: { "data-build-sheet": "", ...(placing && { "data-build-placing": "" }) },
    ...(placing ? { body: [] } : buildGroups(view, width - left - right, look)),
    note: chosen && placement(chosen, view, look, unfold),
  });
};

const plotsHeld = ({ used, total }: NonNullable<BuildScreen["plots"]>, look: HudLook): UiBox =>
  kitOf(look).chip(`${used} / ${total}`, { iconUrl: iconUrl("hexagon"), tip: words.plotsUsed(used, total) });

const buildGroups = (view: BuildScreen, width: number, look: HudLook) => {
  const groups = GROUPS.map((group) => ({ group, tiles: tilesIn(view.tiles, group) })).filter(
    ({ tiles }) => tiles.length,
  );
  const { cardGrid } = kitOf(look);
  const across = look.phone && groups.length ? groups.length : 1;
  const groupWidth = (width - GROUP_GAP * (across - 1)) / across;
  const columns = look.phone || view.tiles.length === 1 ? 1 : GROUPS.length;
  const grid = { width, across, gap: GROUP_GAP };
  const cards = { width: groupWidth, across: columns, gap: CARD_GAP };
  const cardWidth = (groupWidth - CARD_GAP * (columns - 1)) / columns;
  const families = groups.map(({ group, tiles }) => ({
    group,
    choices: tiles.map((tile) => buildCard(tile, view, look)),
  }));
  const height = Math.max(
    0,
    ...families.flatMap(({ choices }) => choices.map((card) => heightWithin(card, cardWidth))),
  );
  const sections = families.map(({ group, choices }) =>
    column(
      [
        !look.phone && groups.length > 1 && groupHead(group, look),
        cardGrid(
          choices.map((card) => ({ ...card, height, justify: "start" as const })),
          cards,
        ),
      ],
      {
        gap: 4,
        element: { tag: "section", label: words.buildGroups[group], attributes: { "data-build-group": group } },
      },
    ),
  );
  const headings = groups.map(({ group }) => groupHead(group, look));
  return {
    over: look.phone && groups.length > 1 ? [cardGrid(headings, grid)] : undefined,
    body: [cardGrid(sections, grid)],
  };
};

const tilesIn = (tiles: readonly BuildTile[], group: BuildGroup): BuildTile[] =>
  tiles.filter((tile) => tile.group === group).toSorted((one, other) => one.opensAt - other.opensAt);

const groupHead = (group: BuildGroup, { type, tone, phone }: HudLook): UiBox =>
  row([text(words.buildGroups[group], type.labelStrong, tone.gold, { shrink: true })], {
    align: "center",
    justify: phone ? "center" : "start",
  });

const buildCard = (tile: BuildTile, view: BuildScreen, look: HudLook): UiBox => {
  const { key, name, icon, standing, does, makes, adds } = tile;
  const locked = standing.kind === "level";
  const alone = view.tiles.length === 1;
  const card = kitOf(look).card({
    key,
    title: name,
    pictureUrl: iconUrl(icon),
    pictureSize: alone ? 80 : PICTURE,
    pictureAt: alone ? "side" : "top",
    pictureWhole: true,
    corner: locked ? image(iconUrl("lock"), SMALL_ICON) : undefined,
    chosen: key === view.chosen,
    state: isOutOfReach(tile) ? "locked" : "plain",
    press: () => view.onChoose(key),
    attributes: { "data-build-card": name, ...(isOutOfReach(tile) && { "data-locked": "" }) },
    foot: column(
      [
        makes && madeRate(makes, view.bane, look.type.label, look),
        adds && text(adds, look.type.label, look.tone.good, { align: "center", shrink: true }),
        cardPrice(standing, look),
        locked && needsRank(standing.level, look),
      ],
      { gap: 2, align: "center" },
    ),
  });
  const showWhen = key === view.chosen ? key : undefined;
  return { ...card, element: { ...card.element!, tip: `${name}: ${rankedText(does)}`, showWhen } };
};

const isOutOfReach = ({ standing }: BuildTile): boolean => standing.kind === "level" || standing.short !== undefined;

const needsRank = (level: number, { type, tone }: HudLook): UiNode =>
  text(words.requiresRank(rankName(level)), type.label, tone.ink, {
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

const placement = (tile: BuildTile, view: BuildScreen, look: HudLook, unfold?: UiBox): UiBox => {
  const { note, actions } = buildFoot(tile, view, look);
  const { type, tone } = look;
  const gain = gainOf(tile, view, look);
  const product = tile.makes && words.buildingPanel.produces;
  const label = view.folded ? product : tile.name;
  return column(
    [
      row(
        [
          label &&
            text(label, view.folded ? type.body : type.strong, view.folded ? tone.muted : tone.gold, { shrink: true }),
          { ...gain, shrink: true },
        ],
        { gap: 8, justify: "between", align: "center" },
      ),
      view.here?.tastes && tastesRow(view.here.tastes, look),
      view.folded && kitOf(look).rule(),
      view.refusal
        ? note
        : row([text(words.buildingPanel.cost, type.body, tone.muted), note], {
            justify: "between",
            align: "center",
            gap: 8,
          }),
      row([unfold, ...actions.map((action) => ({ ...action, grow: 1 }))], { gap: 8, align: "center" }),
    ],
    { gap: view.folded ? 10 : 4, element: { tag: "div", attributes: { "data-build-chosen": "" } } },
  );
};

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

const figuresRow = (figures: readonly PlotFigure[], bane: BaneCut | null, look: HudLook): UiBox =>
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
    { gap: 10, wrap: true, align: "center", element: { tag: "span", attributes: { "data-build-does": "" } } },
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
