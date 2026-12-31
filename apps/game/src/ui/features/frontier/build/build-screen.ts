import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { PlotFigure } from "./plot-effect";
import type { HudLook } from "@/three/ui/hud-look";
import { courtMark, kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, resourceMeaning } from "@/ui/design-system/icon-meaning";
import type { Price } from "@/ui/design-system/kit/price-faces";
import type { Wait } from "@/ui/design-system/kit/reasons";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { type RankedWords, rankedText, words } from "@/ui/design-system/kit/words";
import { formatShortDuration, rankName } from "@bibliothecadao/types";

import { type BaneCut, cutFigure } from "../frame/bane-cut";
import { madeRate } from "../production/made-rate";
import { pricesOf } from "../sites/site-card-screen";
import { verbFoot } from "../verb-foot";
import type { BuildGroup } from "./build-options";

export interface BuildTile {
  count?: { standing: number; cap: number };
  key: string;
  group: BuildGroup;
  opensAt: number;
  icon: IconMeaning;
  pictureUrl?: string;
  name: string;
  does: RankedWords;
  makes?: { icon: IconMeaning; rate: string };
  adds?: string;
  targets?: readonly IconMeaning[] | "pets";
  storage?: string;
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
  adjacent?: boolean;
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
const SMALL_ICON = 16;

export const buildScreen = (view: BuildScreen, space: FrameSpace): UiBox => {
  const chosen = view.tiles.find(({ key }) => key === view.chosen);
  const { look, width, height } = space;
  const { frame, button } = kitOf(look);
  const placing = view.folded && chosen;

  const plots = !placing && view.plots;
  const unfold =
    placing && view.tiles.length > 1 && view.onUnfold
      ? button(words.places.allBuildings, view.onUnfold, { size: "small" })
      : undefined;
  return frame({
    title: words.build,
    context: placing
      ? text(chosen.name, look.type.strong, look.tone.gold)
      : plots
        ? text(words.plotsUsed(plots.used, plots.total), look.type.strong, look.tone.gold)
        : undefined,
    closing: { label: words.close, close: view.onClose },
    width,
    maxHeight: height,
    attributes: { "data-build-sheet": "", ...(placing && { "data-build-placing": "" }) },
    body: placing ? [] : [buildingLedger(view, look)],
    note: chosen && placement(chosen, view, look, unfold),
  });
};

const buildingLedger = (view: BuildScreen, look: HudLook): UiBox => {
  const groups = GROUPS.flatMap((group) => {
    const cards = view.tiles
      .filter((tile) => tile.group === group)
      .toSorted((a, b) => a.opensAt - b.opensAt)
      .map((tile) => buildCard(tile, view, look));
    if (!cards.length) return [];
    const heading = row(
      [
        text(words.buildGroups[group], look.type.labelStrong, look.tone.gold, {
          element: { tag: "span", attributes: { "data-build-heading": group } },
        }),
      ],
      { pad: [8, 6, 2, 6] },
    );
    return [heading, ...kitOf(look).ruled(cards)];
  });
  return column(groups, { gap: 4 });
};

const PAW = courtMark(
  "M16 14C11 14 4 22 5 26C6 31 12 28 16 28C20 28 26 31 27 26C28 22 21 14 16 14ZM1 13a3 4 0 1 0 6 0a3 4 0 1 0-6 0M8 7a3 5 0 1 0 6 0a3 5 0 1 0-6 0M18 7a3 5 0 1 0 6 0a3 5 0 1 0-6 0M25 13a3 4 0 1 0 6 0a3 4 0 1 0-6 0",
);
const bonusLine = (adds: string, { targets = [], does }: BuildTile, { type, tone }: HudLook): UiBox =>
  row(
    [
      text(adds, type.labelStrong, tone.good, { align: "center", lines: 1, leastSize: 10, shrink: true }),
      ...(targets === "pets"
        ? [
            image(PAW, 16, {
              element: {
                tag: "span",
                label: rankedText(does),
                attributes: { role: "img" },
              },
            }),
          ]
        : targets.map((target) => image(courtIcon(target), 14))),
    ],
    { gap: 2, align: "center", justify: "center" },
  );

const buildCard = (tile: BuildTile, view: BuildScreen, look: HudLook): UiBox => {
  const { key, name, icon, standing, does, makes, adds } = tile;
  const locked = standing.kind === "level";
  const wait = standing.kind === "price" ? standing.short?.wait : undefined;
  const chosen = key === view.chosen;
  const unavailable = isOutOfReach(tile);
  const { type, tone } = look;
  const limit = locked
    ? needsRank(standing.level, look)
    : tile.count
      ? text(
          `${tile.count.standing}/${tile.count.cap}`,
          type.labelStrong,
          tile.count.standing >= tile.count.cap ? tone.bad : tone.gold,
        )
      : typeof wait === "number"
        ? waitFor(wait, look)
        : undefined;
  const line = row(
    [
      image(tile.pictureUrl ?? courtIcon(icon, 64), 42, unavailable ? { opacity: 0.5 } : undefined),
      column(
        [
          text(name, type.strong, unavailable ? tone.muted : chosen ? tone.gold : tone.ink, { shrink: true }),
          makes && madeRate(makes, view.bane, type.labelStrong, look),
          adds && bonusLine(adds, tile, look),
        ],
        { gap: 2, grow: 1, align: "start" },
      ),
      column([limit, cardPrice(standing, look)], { align: "end", gap: 4, shrink: true }),
    ],
    { align: "center", gap: 8, pad: [6, 6, 6, 6] },
  );
  const panel = kitOf(look).panel({
    face: "bare",
    key,
    chosen,
    body: [line],
    label: name,
    press: () => view.onChoose(key),
    tip: `${name}: ${rankedText(does)}`,
    attributes: {
      "aria-pressed": String(chosen),
      "data-build-card": name,
      "data-build-group": tile.group,
      ...(unavailable && { "data-locked": "" }),
    },
  });
  return chosen ? { ...panel, element: { ...panel.element!, showWhen: key } } : panel;
};

const isOutOfReach = ({ standing, count }: BuildTile): boolean =>
  (count !== undefined && count.standing >= count.cap) || standing.kind === "level" || standing.short !== undefined;

const needsRank = (level: number, { type, tone }: HudLook): UiNode =>
  row(
    [
      image(courtIcon("lock"), 12),
      text(rankName(level), type.label, tone.gold, { lines: 1, leastSize: 10, shrink: true }),
    ],
    {
      gap: 2,
      align: "center",
      shrink: true,
      element: { tag: "span", label: words.requiresRank(rankName(level)), attributes: { "data-build-needs": "" } },
    },
  );

const cardPrice = (standing: BuildTile["standing"], look: HudLook): UiBox =>
  row(
    [
      { ...pricesOf(standing.prices, look, { wraps: true }), shrink: true },
      standing.kind === "price" && standing.raised !== undefined && raisedMark(standing.raised, look),
    ],
    { gap: 4, align: "center", justify: "center", element: { tag: "span", attributes: { "data-build-price": "" } } },
  );

const waitFor = (seconds: number, { type, tone }: HudLook): UiBox =>
  row(
    [image(courtIcon("hourglass"), 12), text(formatShortDuration(seconds), type.badge, tone.muted, { shrink: true })],
    {
      gap: 2,
      align: "center",
    },
  );

const placement = (tile: BuildTile, view: BuildScreen, look: HudLook, unfold?: UiBox): UiBox => {
  const { note, actions } = buildFoot(tile, view, look);
  const { type, tone } = look;
  const gain = gainOf(tile, view, look);
  const product = tile.makes && words.buildingPanel.produces;

  return column(
    [
      row([product && text(product, type.body, tone.muted, { shrink: true }), { ...gain, shrink: true }], {
        gap: 8,
        justify: "between",
        align: "center",
      }),
      tile.storage && text(tile.storage, type.label, tone.good, { shrink: true }),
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
  if (here?.adjacent)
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
          image(courtIcon(resourceMeaning(resource)), SMALL_ICON),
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
