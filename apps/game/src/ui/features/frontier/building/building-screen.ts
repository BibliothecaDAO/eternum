import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin, sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import type { Fix } from "@/ui/design-system/kit/refusal";
import { type TroopFigures, words } from "@/ui/design-system/kit/words";
import type { PlaceFill } from "@bibliothecadao/eternum";
import { formatAmount, sharedWords, type TroopType } from "@bibliothecadao/types";

import { clearingButton, type ClearingEntry } from "./clearing-button";
import { compareTable } from "../compare-table";
import { formatBps } from "../build/place-gain";
import { type PlaceTastes, tastesRow } from "../build/place-lines";
import { deleteAsk } from "../delete-ask";
import { troopTraits } from "../deploy/troop-figures";
import { type BaneCut, cutLine } from "../frame/bane-cut";
import { madeRate } from "../production/made-rate";
import { isPrice, researchPrices } from "../research/research-reason";
import { firstMissing, type Need, needLine, type TreeNode } from "../research/research-tree";
import { combatMarkOf } from "../sites/combat-mark";
import { verbFoot } from "../verb-foot";

export interface CardMakes {
  icon: IconMeaning;
  rate: string;
}

export interface CardFish {
  name: string;
  size: number;
  shimmer: boolean;
  shareBps: number;
}

export interface CardFishing {
  busy: boolean;
  wait: number;
  caught?: CardFish;
  fish: () => void;
  choice?: readonly { fish?: CardFish; keep: () => void }[];
}

export interface PastureOrders {
  clearing: ClearingEntry;
  meadow?: () => void;
  housing?: { pets: number; busy: boolean; house: () => void };
}

export interface BuildingOrders {
  sending: boolean;
  fix: (need: Need) => Fix | undefined;
  onResearch: () => void;
  fishing?: CardFishing;
  pasture?: PastureOrders;
  removal: {
    asking: boolean;
    busy: boolean;
    refund: { back: number; storageFull: boolean } | undefined;
    ask: () => void;
    keep: () => void;
    remove: () => void;
  };
}

export interface PlaceNow {
  strengthBps: number;
  fill?: PlaceFill;
  waiting?: number;
  wantsPets?: boolean;
  tastes: PlaceTastes;
}

export interface BuildingScreen {
  place?: PlaceNow;
  nearby?: string;
  name: string;
  icon: IconMeaning;
  standing: number;
  makes: CardMakes | undefined;
  troop?: { category: TroopType; figures: TroopFigures };
  node: TreeNode | undefined;
  bane: BaneCut | null;
  orders?: BuildingOrders;
  onClose: () => void;
}

const GAP = 12;

const upgradeOffered = ({ orders, node }: Pick<BuildingScreen, "orders" | "node">): TreeNode | undefined =>
  orders && node && node.state !== "done" ? node : undefined;

export const buildingScreen = (view: BuildingScreen, { look, width, height }: FrameSpace): UiBox => {
  const { name, makes, place, nearby, troop, node, bane, orders } = view;
  const next = upgradeOffered(view);
  const foot = orders && buildingFoot(next, orders, look, width);
  return kitOf(look).frame({
    title: name,
    banner: {
      eyebrow: words.buildingFigures.standing(view.standing),
      artUrl: iconUrl(view.icon, 128),
      painting: "rising-roofs",
    },
    closing: { label: words.close, close: view.onClose },
    width,
    maxHeight: height,
    attributes: { "data-building-card": "" },
    body: [
      column(
        [
          makes &&
            row(
              [
                text(words.buildingPanel.produces, look.type.body, look.tone.muted),
                madeRate(makes, bane, look.type.strong, look),
              ],
              { justify: "between", align: "center" },
            ),
          makes && bane && cutLine(look, bane),
          nearby !== undefined && text(words.places.nearby(nearby), look.type.label, look.tone.good, { shrink: true }),
          ...kitOf(look).ruled([
            place && !orders?.fishing?.choice && placeCard(place, look, foot?.inline),
            orders?.fishing?.caught && catchCard(orders.fishing.caught, orders.fishing, look),
            troop && troopTraitsCard(troop.category, troop.figures, look),
            node && outputTable(node, next, orders !== undefined, look),
          ]),
          orders?.pasture && !orders.removal.asking && pastureViews(orders.pasture, look),
        ],
        { gap: GAP },
      ),
    ],
    note: foot?.inline && !place ? row([foot.inline]) : foot?.note,
    actions: foot?.actions,
  });
};

interface Foot {
  inline?: UiBox;
  note?: UiBox;
  actions?: UiBox[];
}

const buildingFoot = (next: TreeNode | undefined, orders: BuildingOrders, look: HudLook, width: number): Foot => {
  const { asking, busy, ask } = orders.removal;
  if (asking) return removalQuestion(orders.removal, look);
  const upgrade = next && researchFoot(next, orders, look);
  const removal = deleteAsk(look, words.buildingPanel.delete, ask, busy);
  if (orders.fishing) return fishingFoot(orders.fishing, removal, look);
  if (orders.pasture) return pastureFoot(orders.pasture, removal, look);
  if (!upgrade) return { inline: removal };
  const { note, actions } = upgrade;
  const doors = row([removal, column([], { grow: 1 }), ...actions], { gap: GAP, align: "center" });
  const beside = width - 2 * look.skin.window.inside - sizeWithin(doors, Infinity).width;
  if (!fitsInTwoLines(note, beside)) return { actions: [column([note, doors], { gap: GAP })] };
  return { note: row([removal, column([note], { grow: 1 })], { gap: GAP, align: "center" }), actions };
};

const catchCard = (caught: CardFish, { choice, busy }: CardFishing, look: HudLook): UiBox => {
  const { type, tone } = look;
  return kitOf(look).panel({
    face: "bare",
    gap: 4,
    attributes: { "data-catch": "" },
    body: [
      text(fishName(caught), type.strong, tone.good, { shrink: true }),
      text(fishTraits(caught), type.label, tone.muted, { lines: 1 }),
      choice &&
        text(choice.some(({ fish }) => !fish) ? words.fishing.room : words.fishing.replace, type.label, tone.ink, {
          shrink: true,
        }),
      choice && fishButtons(choice, busy, look),
    ],
  });
};

export const fishName = ({ name, shareBps }: CardFish): string => words.fishing.caught(name, formatBps(shareBps));

export const fishTraits = ({ size, shimmer }: CardFish): string =>
  [words.fishing.size(size), shimmer && words.fishing.shimmer].filter(Boolean).join(" · ");

export const fishButtons = (choice: NonNullable<CardFishing["choice"]>, busy: boolean, look: HudLook) => {
  const { button } = kitOf(look);
  const buttons = choice.map(({ fish, keep }) => {
    const label = fish ? [fishName(fish), fishTraits(fish)].join(" · ") : words.fishing.empty;
    const control = button(label, keep, { inline: true, size: "small", spoken: label, grow: 1, disabled: busy });
    if (!fish) return control;
    return {
      ...control,
      height: Math.max(control.height ?? 0, look.type.labelStrong.line + look.type.label.line + 8),
      pad: [0, 6, 0, 6] as const,
      children: [
        column(
          [
            text(fishName(fish), look.type.labelStrong, look.tone.ink, { lines: 1, shrink: true }),
            text(fishTraits(fish), look.type.label, look.tone.gold, { lines: 1, shrink: true }),
          ],
          { align: "center", grow: 1 },
        ),
      ],
    };
  });
  return column(
    Array.from({ length: Math.ceil(buttons.length / 2) }, (_, i) => row(buttons.slice(i * 2, i * 2 + 2), { gap: 4 })),
    { gap: 4, element: { tag: "div", attributes: { "data-fish-rooms": "" } } },
  );
};

const fishingFoot = ({ busy, wait, fish }: CardFishing, removal: UiBox, look: HudLook): Foot => {
  const { button } = kitOf(look);
  return {
    note: row([removal]),
    actions: [
      button(wait > 0 ? words.fishing.fishIn(wait) : words.fishing.fish, fish, {
        kind: "primary",
        disabled: wait > 0,
        busy: busy ? words.fishing.busy : undefined,
      }),
    ],
  };
};

const pastureFoot = ({ housing }: PastureOrders, removal: UiBox, look: HudLook): Foot => {
  if (!housing) return { inline: removal };
  const fill = kitOf(look).button(words.places.fill(housing.pets), housing.house, {
    kind: "primary",
    busy: housing.busy ? words.places.housing : undefined,
  });
  return { note: row([removal]), actions: [fill] };
};

const pastureViews = ({ clearing, meadow }: PastureOrders, look: HudLook): UiBox =>
  row([clearingButton(clearing, look), meadow && kitOf(look).button(words.clearing.meadow, meadow, { inline: true })], {
    gap: 8,
    align: "center",
  });

const fitsInTwoLines = (note: UiBox, width: number): boolean =>
  heightWithin(note, width) <= 2 * heightWithin(note, Infinity);

const removalQuestion = ({ busy, refund, keep, remove }: BuildingOrders["removal"], look: HudLook): Foot => {
  const { button } = kitOf(look);
  return {
    note: column([refund !== undefined && refundLine(refund, look)]),
    actions: [
      button(words.cancel, keep, { size: "small", disabled: busy }),
      button(words.buildingPanel.delete, remove, {
        kind: "danger",
        size: "small",
        iconUrl: iconUrl("trash"),
        disabled: busy,
        spoken: words.buildingPanel.confirmDelete,
      }),
    ],
  };
};

const refundLine = (
  { back, storageFull }: NonNullable<BuildingOrders["removal"]["refund"]>,
  { type, tone }: HudLook,
): UiNode =>
  column(
    [
      text(words.buildingPanel.refund(formatAmount(back)), type.labelStrong, tone.gold),
      storageFull && text(words.buildingPanel.refundStorageFull, type.label, tone.bad),
    ],
    { element: { tag: "p", attributes: { role: "status", "data-removal-refund": "" } } },
  );

const placeCard = (
  { strengthBps, fill, wantsPets, tastes, waiting }: PlaceNow,
  look: HudLook,
  removal?: UiBox,
): UiBox => {
  const { type, tone } = look;
  return kitOf(look).panel({
    face: "bare",
    gap: 8,
    attributes: { "data-place-now": "" },
    body: [
      row(
        [
          text(words.places.strength, type.labelStrong, tone.ink, { lines: 1 }),
          text(formatBps(strengthBps), type.strongLarge, tone.good, {
            lines: 1,
            element: { tag: "span", attributes: { "data-place-strength": "" } },
          }),
        ],
        { gap: 6, align: "center", justify: "between" },
      ),
      fill &&
        row(
          [
            text(words.places[fill.of](fill), type.label, tone.ink, {
              lines: 1,
              element: { tag: "span", attributes: { "data-place-fill": "" } },
            }),
            waiting !== undefined && text(words.clearing.waiting(waiting), type.label, tone.muted),
          ],
          { justify: "between", gap: 6 },
        ),
      wantsPets && text(words.places.freePets, type.label, tone.muted, { shrink: true }),
      row([column([tastesRow(tastes, look)], { grow: 1 }), removal], { align: "center", gap: 6 }),
    ],
  });
};

const troopTraitsCard = (category: TroopType, figures: TroopFigures, look: HudLook): UiBox => {
  const { type, tone } = look;
  const mark = combatMarkOf(category);
  const name = sharedWords.frontierTroopNames[category].other;
  return kitOf(look).panel({
    face: "bare",
    gap: 4,
    attributes: { "data-troop-trait-card": category },
    body: [
      row([image(iconUrl(mark.icon), 16), text(`${name} · ${mark.label}`, type.strong, tone.ink, { shrink: true })], {
        gap: 6,
        align: "center",
      }),
      ...words.troopTrait.lines(troopTraits(category), figures).map((line) => text(line, type.label, tone.muted)),
    ],
  });
};

const outputTable = (node: TreeNode, next: TreeNode | undefined, ordered: boolean, look: HudLook): UiBox => {
  return compareTable(
    {
      rows: [
        {
          icon: node.icon,
          word: node.name,
          line: node.gives.line,
          now: node.figure.now,
          next: next?.figure.next,
          grows: ordered,
        },
      ],
    },
    look,
  );
};

const researchFoot = (node: TreeNode, orders: BuildingOrders, look: HudLook) => {
  const missing = firstMissing(node);
  return verbFoot(
    {
      word: words.researchTree.upgrade,
      prices: researchPrices(node),
      refusal:
        missing && !isPrice(missing)
          ? { reason: { kind: "failed", line: needLine(missing) }, fix: orders.fix(missing) }
          : undefined,
      busy: orders.sending ? words.researching : undefined,
      press: orders.onResearch,
    },
    look,
  );
};
