import { isOathResearch, logisticsStamina, loreOpensAtLevel } from "@bibliothecadao/eternum";
import type { IconMeaning, IconMark } from "@/ui/design-system/icon";
import { words, type RankedWords, type Tier } from "@/ui/design-system/kit/words";
import { nativeResearchConstants as research, nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import {
  BuildingType,
  buildingOpensAtLevel,
  formatExact,
  formatFigure,
  formatPercent,
  isOnFrontierBoard,
  rankName,
} from "@bibliothecadao/types";

import { buildingIcon, buildingName } from "../build/building-names";

/**
 * The castle's tree as research.cairo and construction.cairo rule it, read from a realm's facts: every node a player
 * can research, how it stands, each thing its next tier needs (met or not, in the order a player meets them), and
 * what it gives now and next.
 *
 *   - A building row opens once a building of its type stands, and climbs 0 to legendary (five buys);
 *   - the Shrine and the Well are one buy each, Essence only;
 *   - the Ethereal reaches are bought in order, I then II then III, Essence only.
 */

export type LearnedRow = { tier: number };

/** What the tree reads of a realm and its game, in whole units. */
export interface RealmResearchFacts {
  castleLevel: number;
  essence: number;
  labor: number;
  /** Buildings of each building row's type standing (the castle's own labor producer is not a Workshop). */
  standing: Partial<Record<number, number>>;
  learned: Partial<Record<number, LearnedRow>>;
  /** A row's tier's price, as the game's preset sets it. */
  price: (row: number, tier: number) => { essence: number; labor: number };
  board: {
    outputStepBps: number;
    rationStep: number;
    wheatPerTroop: number;
    troopsPerHour: number;
    staminaBar: number;
  };
  laborStore: (level: number) => number;
}

export type Branch = keyof typeof words.researchTree.branches;
type ResearchEra = 0 | 1 | 2;
export const RESEARCH_ERAS: readonly ResearchEra[] = [0, 1, 2];
export const researchEraForLevel = (level: number): ResearchEra =>
  RESEARCH_ERAS[Math.min(RESEARCH_ERAS.length - 1, Math.max(0, level))]!;
/** done: nothing left to buy; ready: buyable now; short: open, the Essence or labor not held yet; locked: waits on a step. */
export type NodeState = keyof typeof words.researchTree.states;

export type ResearchLinkState = "done" | "ready" | "locked";

export interface ResearchLink {
  key: string;
  from: string;
  to: string;
  state: ResearchLinkState;
}

/** One thing a node's next tier needs, and whether the realm has it. */
export type Need =
  | { kind: "level"; met: boolean; level: string }
  | { kind: "stands"; met: boolean; building: string; icon: IconMeaning }
  | { kind: "tier"; met: boolean; node: string; icon: IconMeaning }
  | { kind: "store"; met: boolean; limit: number; need: number; level: string }
  | { kind: "essence" | "labor"; met: boolean; have: number; need: number };

/**
 * One thing a building row's research gives: its mark and word, what it does, its figure now, and with the next tier
 * (none at the top). Every surface that shows the figure shows what it does beside it.
 */
export type Figure = {
  icon: IconMark;
  name: string;
  line: string;
  now: RankedWords | string;
  next?: RankedWords | string;
};

export interface TreeNode {
  key: string;
  row: number;
  branch: Branch;
  era: ResearchEra;
  icon: IconMeaning;
  name: string;
  /** Tiers learned, and the most it can have: 5 for a building row, 1 for a castle node. */
  tier: number;
  maxTier: number;
  state: NodeState;
  /** The next tier and its price; none once done. */
  nextTier?: Tier;
  price?: { essence: number; labor: number };
  needs: Need[];
  /** What the node does, one line, and its figure now and after the next tier. */
  gives: { line: string; now: RankedWords | string; next?: RankedWords | string; direction?: "higher" | "lower" };
  shortEffect: string;
  job?: string;
  figures: Figure[];
  /** The nodes this one leads to (the tree's lines). */
  leadsTo: string[];
}

const ROWS = {
  farm: research.ROW_FARM,
  workshop: research.ROW_WORKSHOP,
  lore: research.ROW_LORE,
} as const;

type ResearchRow = Extract<keyof typeof research, `ROW_${string}`>;

const totalPercent = (bps: number) => formatPercent(1 + bps / 10_000);
export const readResearchTree = (realm: RealmResearchFacts): TreeNode[] => {
  const learned = (row: number) => realm.learned[row] ?? { tier: 0 };
  const store = realm.laborStore(realm.castleLevel);
  const levelFor = (labor: number) => {
    const level = [0, 1, 2, 3].find((at) => realm.laborStore(at) >= labor);
    return rankName(level ?? 3);
  };

  const buildingNeeds = (
    row: number,
    category: BuildingType,
    name: string,
    icon: IconMeaning,
    tier: number,
    extra: Need[],
  ): Need[] => {
    const price = realm.price(row, tier);
    const standing = (realm.standing[row] ?? 0) > 0;
    const opensAt = buildingOpensAtLevel(category);
    const levelNeed: Need[] =
      opensAt > 0 && isOnFrontierBoard(category) && !standing
        ? [{ kind: "level", met: realm.castleLevel >= opensAt, level: rankName(opensAt) }]
        : [];
    return [
      ...extra,
      ...levelNeed,
      { kind: "stands", met: standing, building: name, icon },
      ...(price.labor > store
        ? [{ kind: "store", met: false, limit: store, need: price.labor, level: levelFor(price.labor) } as const]
        : []),
      { kind: "essence", met: realm.essence >= price.essence, have: realm.essence, need: price.essence },
      { kind: "labor", met: realm.labor >= price.labor, have: realm.labor, need: price.labor },
    ];
  };

  const buildingNode = (
    row: number,
    category: BuildingType,
    branch: Branch,
    gives: (tier: number) => TreeNode["gives"],
    shortEffect: (tier: number) => string,
    options: {
      extra?: Need[];
      figures?: (tier: number) => Figure[];
      leadsTo?: string[];
      job?: string;
    } = {},
  ): TreeNode => {
    const tier = learned(row).tier;
    const name = buildingName(category);
    const icon = buildingIcon(category);
    const constructionGrant =
      tier === 0 &&
      [research.ROW_SUPPLY_YARD, research.ROW_CONSCRIPTION, research.ROW_RATIONS].some((value) => value === row);
    const maximum = isOathResearch(row) ? research.OATH_SLOTS_STEPS : 5;
    const next = tier < maximum ? tier + 1 : undefined;
    const nextNeeds = (at: number) => {
      const needs = buildingNeeds(row, category, name, icon, at, options.extra ?? []);
      return constructionGrant
        ? needs.filter((need) => need.kind === "level" || need.kind === "stands" || need.kind === "tier")
        : needs;
    };
    const needs = next === undefined ? [] : nextNeeds(next);
    const era = researchEraForLevel(buildingOpensAtLevel(category));
    return {
      key: `row-${row}`,
      row,
      branch,
      era,
      icon,
      name,
      tier,
      maxTier: maximum,
      state: constructionGrant ? "locked" : stateOf(next === undefined, needs),
      nextTier: next === undefined ? undefined : (next as Tier),
      price: constructionGrant || next === undefined ? undefined : realm.price(row, next),
      needs,
      gives: gives(tier),
      shortEffect: shortEffect(tier),
      figures: options.figures?.(tier) ?? [],
      leadsTo: options.leadsTo ?? [],
      job: options.job,
    };
  };

  const outputStep = (tier: number) => ({
    now: totalPercent(tier * realm.board.outputStepBps),
    next: tier < 5 ? totalPercent((tier + 1) * realm.board.outputStepBps) : undefined,
  });
  const outputRow = (row: number, category: BuildingType, icon: IconMeaning, [name, line]: readonly [string, string]) =>
    buildingNode(
      row,
      category,
      "economy",
      (tier) => ({ line, ...outputStep(tier) }),
      (tier) => {
        const step = outputStep(tier);
        return step.next ? words.researchTree.step(step.now, step.next) : step.now;
      },
      {
        figures: (tier) => [{ icon, name, line, ...outputStep(tier) }],
      },
    );

  const rows = {
    ROW_FARM: [outputRow(ROWS.farm, BuildingType.ResourceWheat, "fields", words.researchTree.outputs.fields)],
    ROW_WORKSHOP: [outputRow(ROWS.workshop, BuildingType.ResourceLabor, "tools", words.researchTree.outputs.tools)],
    ROW_CONSCRIPTION: [
      buildingNode(
        research.ROW_CONSCRIPTION,
        BuildingType.ConscriptionCamp,
        "army",
        (tier) => ({ line: words.researchTree.conscriptionLine, ...conscriptionStep(tier, realm.board) }),
        (tier) =>
          words.researchTree.shortEffects.troops(
            troopsAnHourAt(tier, realm.board),
            tier < 5 ? troopsAnHourAt(tier + 1, realm.board) : undefined,
          ),
        {
          job: words.researchTree.conscriptionLine,
          figures: (tier) => [
            {
              icon: "troops",
              name: words.researchTree.troopsAnHour,
              line: words.researchTree.atEach(buildingName(BuildingType.ResourceKnightT1)),
              ...conscriptionFigure(tier, realm.board),
            },
          ],
        },
      ),
    ],
    ROW_RATIONS: [
      buildingNode(
        research.ROW_RATIONS,
        BuildingType.RationsDepot,
        "army",
        (tier) => ({ line: words.researchTree.rationsLine, ...rationsStep(tier, realm.board) }),
        (tier) =>
          words.researchTree.shortEffects.rations(
            wheatATroopAt(tier, realm.board),
            tier < 5 ? wheatATroopAt(tier + 1, realm.board) : undefined,
          ),
        {
          job: words.researchTree.rationsLine,
          figures: (tier) => [
            {
              icon: "wheat",
              name: words.researchTree.wheatATroop,
              line: words.researchTree.onEachDeploy,
              ...rationsFigure(tier, realm.board),
            },
          ],
        },
      ),
    ],
    ROW_KNIGHT_OATHS: oathNode(research.ROW_KNIGHT_OATHS, BuildingType.ResourceKnightT1),
    ROW_SCOUT_OATHS:
      realm.castleLevel >= buildingOpensAtLevel(BuildingType.ScoutsLodge)
        ? oathNode(research.ROW_SCOUT_OATHS, BuildingType.ScoutsLodge)
        : [],
    ROW_ARCHER_OATHS:
      realm.castleLevel >= buildingOpensAtLevel(BuildingType.ResourceArcherT1)
        ? oathNode(research.ROW_ARCHER_OATHS, BuildingType.ResourceArcherT1)
        : [],
    ROW_SUPPLY_YARD: [
      buildingNode(
        research.ROW_SUPPLY_YARD,
        BuildingType.SupplyYard,
        "army",
        (tier) => ({ line: words.researchTree.newArmiesStart("Logistics"), ...logisticsStep(tier, realm.board) }),
        (tier) =>
          words.researchTree.shortEffects.logistics(
            logisticsStaminaAt(tier, realm.board),
            tier < 5 ? logisticsStaminaAt(tier + 1, realm.board) : undefined,
          ),
        {
          figures: (tier) => [
            {
              icon: "stamina",
              name: "Logistics",
              line: words.researchTree.everyNewArmy,
              ...logisticsStep(tier, realm.board),
            },
          ],
        },
      ),
    ],
    ROW_LORE: loreLadder(),
  } satisfies Record<ResearchRow, TreeNode[]>;
  return Object.values(rows).flat();

  function loreLadder(): TreeNode[] {
    const wellPercent = formatExact(nativeRuleConstants.WELL_REFILL_PERCENT);
    const ladder: {
      key: string;
      site: string;
      icon: IconMeaning;
      tier: number;
      line: string;
      now: string;
      shortEffect: () => string;
    }[] = [
      {
        key: "well",
        site: words.well,
        icon: "well",
        tier: research.LORE_WELLS,
        line: words.researchTree.loreDescriptions.well(wellPercent),
        now: words.researchTree.loreEffects.well(wellPercent),
        shortEffect: () => words.researchTree.shortEffects.well(wellPercent),
      },
      {
        key: "shrine",
        site: words.shrine,
        icon: "shrine",
        tier: research.LORE_SHRINES,
        line: words.researchTree.loreDescriptions.shrine,
        now: words.researchTree.loreEffects.shrine,
        shortEffect: () => words.researchTree.shortEffects.shrine,
      },
      {
        key: "spire",
        site: words.spireWord,
        icon: "spire",
        tier: research.LORE_SPIRES,
        line: words.researchTree.loreDescriptions.spire,
        now: words.researchTree.loreEffects.spire,
        shortEffect: () => words.researchTree.shortEffects.spire,
      },
    ];
    return ladder.map((step, index) => {
      const previous = ladder[index - 1];
      const opensAt = loreOpensAtLevel(step.tier);
      const before: Need[] = [
        ...(previous
          ? [
              {
                kind: "tier" as const,
                met: learned(ROWS.lore).tier >= previous.tier,
                node: words.researchTree.lore(previous.site),
                icon: previous.icon,
              },
            ]
          : []),
        ...(opensAt > 0
          ? [{ kind: "level" as const, met: realm.castleLevel >= opensAt, level: rankName(opensAt) }]
          : []),
      ];
      return castleNode(
        step.key,
        ROWS.lore,
        words.researchTree.lore(step.site),
        step.icon,
        { line: step.line, now: step.now },
        step.shortEffect,
        index as ResearchEra,
        step.tier,
        before,
        ladder[index + 1] ? [ladder[index + 1]!.key] : [],
      );
    });
  }

  function oathNode(row: number, category: BuildingType): TreeNode[] {
    const step = (tier: number) => ({
      now: words.researchTree.oathSlots(tier + research.OATH_SLOTS_BASE),
      next:
        tier < research.OATH_SLOTS_STEPS
          ? words.researchTree.oathSlots(tier + research.OATH_SLOTS_BASE + 1)
          : undefined,
    });
    return [
      buildingNode(
        row,
        category,
        "army",
        (tier) => ({ line: words.researchTree.newArmiesStart(words.researchTree.oaths), ...step(tier) }),
        (tier) =>
          words.researchTree.shortEffects.oaths(
            tier + research.OATH_SLOTS_BASE,
            tier < research.OATH_SLOTS_STEPS ? tier + research.OATH_SLOTS_BASE + 1 : undefined,
          ),
        {
          figures: (tier) => [
            { icon: "troops", name: words.researchTree.oaths, line: words.researchTree.everyNewArmy, ...step(tier) },
          ],
        },
      ),
    ];
  }

  function castleNode(
    key: string,
    row: number,
    name: string,
    icon: IconMeaning,
    gives: TreeNode["gives"],
    shortEffect: (done: boolean) => string,
    era: ResearchEra = 0,
    tier = 1,
    before: Need[] = [],
    leadsTo: string[] = [],
  ): TreeNode {
    const done = learned(row).tier >= tier;
    const price = realm.price(row, tier);
    const needs: Need[] = done
      ? []
      : [...before, { kind: "essence", met: realm.essence >= price.essence, have: realm.essence, need: price.essence }];
    return {
      key,
      row,
      branch: "castle",
      era,
      icon,
      name,
      tier: done ? 1 : 0,
      maxTier: 1,
      state: stateOf(done, needs),
      price: done ? undefined : price,
      needs,
      gives: done ? { line: gives.line, now: gives.next ?? gives.now } : gives,
      shortEffect: shortEffect(done),
      figures: [],
      leadsTo,
    };
  }
};

const troopsAnHourAt = (rank: number, board: RealmResearchFacts["board"]) =>
  formatExact((board.troopsPerHour * (10_000 + rank * board.outputStepBps)) / 10_000);
const wheatATroopAt = (rank: number, board: RealmResearchFacts["board"]) =>
  formatFigure(Math.max(0, board.wheatPerTroop - rank * board.rationStep));
const logisticsStaminaAt = (level: number, board: RealmResearchFacts["board"]) =>
  formatFigure(board.staminaBar + logisticsStamina(level));
const conscriptionFigure = (tier: number, board: RealmResearchFacts["board"]): Pick<Figure, "now" | "next"> => ({
  now: troopsAnHourAt(tier, board),
  next: tier < 5 ? troopsAnHourAt(tier + 1, board) : undefined,
});
const rationsFigure = (tier: number, board: RealmResearchFacts["board"]): Pick<Figure, "now" | "next"> => ({
  now: wheatATroopAt(tier, board),
  next: tier < 5 ? wheatATroopAt(tier + 1, board) : undefined,
});
const conscriptionStep = (tier: number, board: RealmResearchFacts["board"]): Pick<Figure, "now" | "next"> => {
  const at = (rank: number) => words.researchTree.effects.troops(troopsAnHourAt(rank, board));
  return { now: at(tier), next: tier < 5 ? at(tier + 1) : undefined };
};
const rationsStep = (
  tier: number,
  board: RealmResearchFacts["board"],
): Pick<TreeNode["gives"], "now" | "next" | "direction"> => {
  const at = (rank: number) => words.researchTree.effects.rations(wheatATroopAt(rank, board));
  return { now: at(tier), next: tier < 5 ? at(tier + 1) : undefined, direction: "lower" };
};
const logisticsStep = (tier: number, board: RealmResearchFacts["board"]): Pick<Figure, "now" | "next"> => {
  const effect = (level: number) => words.researchTree.effects.logistics(logisticsStaminaAt(level, board));
  return { now: effect(tier), next: tier < 5 ? effect(tier + 1) : undefined };
};

/** A node's state from its needs: a missing step locks it; held short of Essence or labor, it waits on them. */
const stateOf = (done: boolean, needs: Need[]): NodeState => {
  if (done) return "done";
  if (
    needs.some(
      (need) =>
        !need.met && (need.kind === "level" || need.kind === "stands" || need.kind === "tier" || need.kind === "store"),
    )
  )
    return "locked";
  return needs.every((need) => need.met) ? "ready" : "short";
};

/** The first thing a node waits on: the one line a locked or short node shows, and the step its fix takes. */
export const firstMissing = (node: TreeNode): Need | undefined => node.needs.find((need) => !need.met);

export const needLine = (need: Need): string => {
  switch (need.kind) {
    case "level":
      return need.met ? words.researchTree.rankMet(need.level) : words.researchTree.needsLevel(need.level);
    case "stands":
      return need.met ? words.researchTree.stands(need.building) : words.researchTree.needsBuilding(need.building);
    case "tier":
      return need.met ? need.node : words.researchTree.needsFirst(need.node);
    case "store":
      return words.researchTree.store(formatExact(need.limit), formatExact(need.need), need.level);
    case "essence":
    case "labor":
      return need.met
        ? words.researchTree.held(
            words.researchTree.nouns[need.kind],
            formatExact(Math.floor(need.have)),
            formatExact(need.need),
          )
        : words.researchTree.needsResource(formatExact(need.need), words.researchTree.nouns[need.kind]);
  }
};

/** Whether the realm can research anything now: the nav's Research dot. */
export const canResearchNow = (nodes: readonly TreeNode[] | undefined): boolean =>
  nodes?.some(({ state }) => state === "ready") ?? false;

export const researchVerb = (row: number): string =>
  isOathResearch(row) ? `${words.researchTree.upgrade} ${words.researchTree.oaths}` : words.researchTree.upgrade;

export const researchActionName = (node: Pick<TreeNode, "row" | "name">): string =>
  isOathResearch(node.row)
    ? `${words.researchTree.upgrade} ${node.name} ${words.researchTree.oaths}`
    : `${words.researchTree.upgrade} ${node.name}`;

const formatPickEffectStep = (
  now: RankedWords | string,
  next?: RankedWords | string,
  direction: "higher" | "lower" = "higher",
): RankedWords | string => {
  if (!next) return now;
  const step = words.researchTree.step(now, next);
  if (direction !== "lower") return step;
  return typeof step === "string" ? `${step} ${words.researchTree.less}` : [...step, ` ${words.researchTree.less}`];
};

export const researchEffectLine = (node: Pick<TreeNode, "gives">): RankedWords | string =>
  formatPickEffectStep(node.gives.now, node.gives.next, node.gives.direction);

const linkStateOf = (from: TreeNode, to: TreeNode): ResearchLinkState => {
  if (to.state === "done") return "done";
  if (from.state === "done" && (to.state === "ready" || to.state === "short")) return "ready";
  return "locked";
};

export const readResearchLinks = (nodes: readonly TreeNode[]): ResearchLink[] => {
  const byKey = new Map(nodes.map((node) => [node.key, node]));
  const links: ResearchLink[] = [];
  for (const from of nodes) {
    for (const targetKey of from.leadsTo) {
      const to = byKey.get(targetKey);
      if (!to) continue;
      links.push({
        key: `${from.key}->${to.key}`,
        from: from.key,
        to: to.key,
        state: linkStateOf(from, to),
      });
    }
  }
  return links;
};
