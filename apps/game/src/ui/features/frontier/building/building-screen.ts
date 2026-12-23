import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { realmShortfall } from "@/ui/design-system/kit/reasons";
import type { Fix, Refusal } from "@/ui/design-system/kit/refusal";
import { type TroopFigures, words } from "@/ui/design-system/kit/words";
import { formatAmount, sharedWords, type TroopType } from "@bibliothecadao/types";

import { compareTable } from "../compare-table";
import { troopTraits } from "../deploy/troop-figures";
import { type BaneCut, cutFigure, cutLine } from "../frame/bane-cut";
import { firstMissing, type Need, needLine, type TreeNode } from "../research/research-tree";
import { combatMarkOf } from "../sites/combat-mark";
import { verbFoot } from "../verb-foot";

export interface CardMakes {
  icon: IconMeaning;
  rate: string;
}

type PriceNeed = Extract<Need, { kind: "essence" }>;

export interface BuildingOrders {
  sending: boolean;
  fix: (need: Need) => Fix | undefined;
  perHour: (kind: PriceNeed["kind"]) => number | undefined;
  onResearch: () => void;
  removal: {
    asking: boolean;
    busy: boolean;
    refund: number | undefined;
    ask: () => void;
    remove: () => void;
  };
}

export interface BuildingScreen {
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

const PORTRAIT = 46;
const MADE_ICON = 20;
const GAP = 12;

export const buildingScreen = (view: BuildingScreen, { look, width, height }: FrameSpace): UiBox => {
  const { name, makes, troop, node, bane, orders } = view;
  const next = orders && node && node.state !== "done" ? node : undefined;
  return kitOf(look).frame({
    title: { spoken: name },
    cue: [buildingHead(view, width, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.onClose },
    width,
    maxHeight: height,
    attributes: { "data-building-card": "" },
    body: [
      column(
        [
          makes && bane && cutLine(look, bane),
          troop && troopTraitsCard(troop.category, troop.figures, look),
          node && outputTable(node, next, orders !== undefined, look),
          orders && removalRow(orders.removal, look),
        ],
        { gap: GAP },
      ),
    ],
    ...(next && orders && researchFoot(next, orders, look)),
  });
};

const buildingHead = ({ name, icon, standing, makes, bane }: BuildingScreen, width: number, look: HudLook): UiBox => {
  const { type, tone } = look;
  return row(
    [
      image(iconUrl(icon), PORTRAIT),
      column(
        [
          text(name, look.windowTitle(width), tone.ink, { element: { tag: "h2" }, lines: 1, shrink: true }),
          row(
            [
              makes && image(iconUrl(makes.icon), MADE_ICON),
              makes &&
                (bane
                  ? cutFigure(look, makes.rate, type.strong, bane)
                  : text(makes.rate, type.strong, tone.good, { lines: 1 })),
              text(words.buildingFigures.standing(standing), type.label, tone.muted, { lines: 1 }),
            ],
            { gap: 6, align: "center" },
          ),
        ],
        { grow: 1, gap: 2, align: "start" },
      ),
    ],
    { gap: GAP, grow: 1, align: "center" },
  );
};

const removalButton = ({ asking, busy, ask, remove }: BuildingOrders["removal"], look: HudLook): UiBox => {
  const { button } = kitOf(look);
  const bin = iconUrl("trash");
  return asking
    ? button(words.ok, remove, {
        kind: "danger",
        size: "small",
        iconUrl: bin,
        disabled: busy,
        spoken: words.buildingPanel.confirmDelete,
      })
    : button(words.buildingPanel.delete, ask, { size: "small", iconUrl: bin, disabled: busy });
};

const removalRow = (removal: BuildingOrders["removal"], look: HudLook): UiBox =>
  row(
    [
      column([removal.asking && removal.refund !== undefined && refundLine(removal.refund, look)], { grow: 1 }),
      removalButton(removal, look),
    ],
    { gap: 8, align: "center", pad: [0, 8, 0, 0] },
  );

const refundLine = (labor: number, { type, tone }: HudLook): UiNode =>
  text(words.buildingPanel.refund(formatAmount(labor)), type.label, tone.ink, {
    element: { tag: "p", attributes: { role: "status", "data-removal-refund": "" } },
  });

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
  const level = (value: number) => text(words.researchTree.level(value), look.type.label, look.tone.muted);
  return compareTable(
    {
      now: level(node.level),
      next: next?.nextLevel === undefined ? undefined : level(next.nextLevel),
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
      prices: node.needs.filter(isPrice).map((need) => ({ of: need.kind, amount: need.need })),
      refusal: missing && refusalOf(missing, orders),
      busy: orders.sending ? words.researching : undefined,
      press: orders.onResearch,
    },
    look,
  );
};

const isPrice = (need: Need): need is PriceNeed => need.kind === "essence";

const refusalOf = (need: Need, { fix, perHour }: BuildingOrders): Refusal => ({
  reason: isPrice(need)
    ? realmShortfall(
        need.kind,
        { held: Math.floor(need.have), perHour: perHour(need.kind), limit: undefined },
        need.need,
      )
    : { kind: "failed", line: needLine(need) },
  fix: fix(need),
});
