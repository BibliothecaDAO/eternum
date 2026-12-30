import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiColor } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl, resourceMeaning } from "@/ui/design-system/icon-meaning";
import type { Price } from "@/ui/design-system/kit/price-faces";
import type { Refusal } from "@/ui/design-system/kit/refusal";
import { words } from "@/ui/design-system/kit/words";
import { formatAmount, REALM_LEVELS, ResourcesIds } from "@bibliothecadao/types";

import { compareTable } from "../compare-table";
import { madeRate } from "../production/made-rate";
import type { NodeState, TreeNode } from "../research/research-tree";
import { verbFoot } from "../verb-foot";

export interface CastleSide {
  level: number;
  art: IconMeaning;
  plots: number;
  wheatStore: number | undefined;
  laborStore: number | undefined;
  slots: number | undefined;
  maxArmySize: number;
}

export interface CastleUpgradeOrder {
  next: CastleSide;
  prices: readonly (Price & { short: boolean })[];
  refusal: Refusal | undefined;
  sending: boolean;
  onUpgrade: () => void;
}

export interface CastleScreen {
  clearing?: { count: string; open: () => void };
  now: CastleSide;
  laborRate: string;
  lore: readonly TreeNode[];
  upgrade: CastleUpgradeOrder | undefined;
  onLore: (node: string) => void;
  onClose: () => void;
}

const LEVEL_ART = 24;
const LORE_ART = 32;
const LORE_MARK = 12;
const GAP = 10;

const LORE_MARKS: Record<NodeState, IconMeaning | undefined> = {
  done: "check",
  ready: "research",
  short: undefined,
  locked: "lock",
};

export const castleScreen = (view: CastleScreen, { look, width, height }: FrameSpace): UiBox => {
  const { now, upgrade, lore } = view;
  const [, right, , left] = look.window.bodyPad;
  return kitOf(look).frame({
    title: words.castle,
    banner: { eyebrow: words.realm, artUrl: iconUrl(now.art, 128), painting: "season-citadel" },
    closing: { label: words.close, close: view.onClose },
    width,
    maxHeight: height,
    attributes: { "data-castle-card": "" },
    body: [
      column(
        [
          laborMade(view.laborRate, look),
          compareTable(
            {
              lead: view.clearing && clearingButton(view.clearing, look),
              now: levelHead(now, look, look.tone.gold),
              next: upgrade && levelHead(upgrade.next, look, look.tone.good),
              rows: castleRows(now, upgrade?.next),
            },
            look,
          ),
          lore.length > 0 && loreCards(view, width - left - right, look),
        ],
        { gap: GAP },
      ),
    ],
    ...(upgrade && upgradeFoot(upgrade, look)),
  });
};

const upgradeFoot = ({ prices, refusal, sending, onUpgrade }: CastleUpgradeOrder, look: HudLook) => {
  const reason = refusal?.reason;
  const priced = reason?.kind === "short" && reason.counted !== "limit";
  return verbFoot(
    {
      word: words.upgrade,
      prices,
      refusal: priced ? undefined : refusal,
      busy: sending ? words.upgrading : undefined,
      press: onUpgrade,
    },
    look,
  );
};

const laborMade = (rate: string, look: HudLook): UiBox =>
  row(
    [
      text(words.buildingFigures.castleMakes(words.labor), look.type.body, look.tone.muted, { shrink: true }),
      madeRate({ icon: "labor", rate }, null, look.type.strong, look),
    ],
    {
      gap: 6,
      justify: "between",
      align: "center",
    },
  );

const clearingButton = ({ count, open }: NonNullable<CastleScreen["clearing"]>, look: HudLook) =>
  kitOf(look).panel({
    face: "button",
    label: words.clearing.name,
    attributes: { "aria-description": count },
    press: open,
    voice: "click",
    grow: 1,
    height: look.control,
    align: "center",
    justify: "center",
    body: [
      row(
        [
          image(iconUrl("pasture"), LEVEL_ART),
          column([
            text(words.clearing.name, look.type.labelStrong, look.tone.ink),
            text(count, look.type.label, look.tone.gold),
          ]),
        ],
        { align: "center", gap: 6 },
      ),
    ],
  });

const levelHead = ({ art, level }: CastleSide, { type }: HudLook, ink: UiColor): UiBox =>
  column([image(iconUrl(art), LEVEL_ART), text(REALM_LEVELS[level]!, type.labelStrong, ink, { lines: 1 })], {
    align: "center",
  });

const castleRows = (now: CastleSide, next: CastleSide | undefined) => {
  const gives = (icon: IconMeaning, word: string, at: (side: CastleSide) => number | undefined) => ({
    icon,
    word,
    now: formatAmount(at(now)),
    next: next && formatAmount(at(next)),
    grows: next !== undefined && (at(next) ?? 0) > (at(now) ?? 0),
  });
  return [
    gives("hexagon", words.castleGives.plots, (side) => side.plots),
    gives(resourceMeaning(ResourcesIds.Wheat), words.castleGives.wheatStorage, (side) => side.wheatStore),
    gives(resourceMeaning(ResourcesIds.Labor), words.castleGives.laborStorage, (side) => side.laborStore),
    gives("army", words.castleGives.slots, (side) => side.slots),
    gives("troops", words.castleGives.maxArmySize, (side) => side.maxArmySize),
  ];
};

const loreCards = ({ lore, onLore }: CastleScreen, width: number, look: HudLook): UiBox =>
  kitOf(look).cardGrid(
    lore.map((node) => loreCard(node, onLore, look)),
    { width, across: lore.length, gap: GAP },
  );

const loreCard = (node: TreeNode, open: (node: string) => void, look: HudLook): UiBox => {
  const mark = LORE_MARKS[node.state];
  const card = kitOf(look).card({
    key: node.key,
    title: node.name,
    pictureUrl: iconUrl(node.icon),
    pictureSize: LORE_ART,
    corner: mark && image(iconUrl(mark), LORE_MARK),
    state: node.state === "locked" && node.level === 0 ? "locked" : "plain",
    press: () => open(node.key),
    attributes: { "data-node": node.key, "data-state": node.state },
  });
  return { ...card, element: { ...card.element!, tip: loreTip(node) } };
};

const loreTip = ({ name, state, essence }: TreeNode): string =>
  `${name} · ${state === "done" ? words.researchTree.states.done : words.researchTree.price(formatAmount(essence))}`;
