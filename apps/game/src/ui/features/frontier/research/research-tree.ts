import { nextResearchLevel, oathSlotsAt, type ResearchRow } from "@bibliothecadao/eternum";
import { researchStamina } from "@bibliothecadao/eternum/troop-stamina";
import type { IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";
import { nativeResearchConstants as research, nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import {
  buildingName,
  sharedWords,
  formatExact,
  formatFigure,
  formatPercent,
  formatToTheTenth,
  frontierTroopName,
  rankName,
  REALM_LEVELS,
  type RealmLevels,
  RESOURCE_PRECISION_BIGINT,
  type TroopType,
} from "@bibliothecadao/types";

/** What the tree reads of a realm and its game, in whole units. */
export interface RealmResearchFacts {
  castleLevel: number;
  essence: number;
  level: (row: number) => number;
  rule: (row: number) => ResearchRow;
  board: {
    storageStepBps: number;
    supportBps: number;
    outputStepBps: number;
    rationStep: number;
    wheatPerTroop: number;
    troopsPerMinute: number;
    staminaBar: number;
    doctrineStepBps: number;
    homecomingStepBps: number;
  };
  raisedTroop: TroopType | null;
}

export const RESEARCH_ERAS: readonly RealmLevels[] = REALM_LEVELS.map((_, level) => level);
export const researchEraForLevel = (level: number): RealmLevels =>
  RESEARCH_ERAS[Math.min(RESEARCH_ERAS.length - 1, Math.max(0, level))]!;
export type NodeState = "ready" | "short" | "done" | "locked";

type ResearchLinkState = "done" | "ready" | "locked";

interface ResearchLink {
  key: string;
  from: string;
  to: string;
  state: ResearchLinkState;
}

export type Need =
  | { kind: "castle"; met: boolean; level: string }
  | { kind: "node"; met: boolean; node: string; icon: IconMeaning }
  | { kind: "essence"; met: boolean; have: number; need: number };

type Step = { now: string; next?: string };

export interface TreeNode {
  key: string;
  row: number;
  caption: string;
  era: RealmLevels;
  icon: IconMeaning;
  name: string;
  level: number;
  lastLevel?: number;
  state: NodeState;
  nextLevel?: number;
  essence?: number;
  needs: Need[];
  gives: Step & { line: string; lower?: boolean };
  figure: Step;
  loreReward?: IconMeaning;
  doctrine?: { raised: TroopType | null; now: string; next: string };
  /** The nodes this one leads to (the tree's lines). */
  leadsTo: string[];
}

type ResearchRowName = Extract<keyof typeof research, `${string}_RESEARCH`>;

interface LevelledResearch {
  caption: string;
  icon: IconMeaning;
  name: string;
  line: string;
  figureAt: (level: number) => string;
  effect?: (figure: string) => string;
  lower?: boolean;
}

export const readResearchTree = (realm: RealmResearchFacts): TreeNode[] => {
  const { board } = realm;
  const tree = words.researchTree;
  const outputAt = (level: number) => formatPercent(1 + (level * board.outputStepBps) / 10_000);
  const rows = {
    FIELDS_RESEARCH: levelledNode(realm, research.FIELDS_RESEARCH, {
      caption: buildingName(research.FARM, true),
      icon: "fields",
      name: tree.names.fields,
      line: tree.lines.fields,
      figureAt: outputAt,
    }),
    TOOLS_RESEARCH: levelledNode(realm, research.TOOLS_RESEARCH, {
      caption: buildingName(research.WORKSHOP, true),
      icon: "tools",
      name: tree.names.tools,
      line: tree.lines.tools,
      figureAt: outputAt,
    }),
    CONSCRIPTION_RESEARCH: levelledNode(realm, research.CONSCRIPTION_RESEARCH, {
      caption: sharedWords.amount.perMinute(words.troops),
      icon: "map-army",
      name: tree.names.conscription,
      line: tree.lines.conscription,
      figureAt: (level) => formatToTheTenth((board.troopsPerMinute * (10_000 + level * board.outputStepBps)) / 10_000),
      effect: tree.effects.troops,
    }),
    LORE_RESEARCH: loreNodes(realm),
    OATH_SLOTS_RESEARCH: levelledNode(realm, research.OATH_SLOTS_RESEARCH, {
      caption: tree.caption.slots,
      icon: "strength",
      name: tree.names.oathSlots,
      line: tree.lines.oathSlots(oathSlotsAt(realm.level(research.OATH_SLOTS_RESEARCH))),
      figureAt: (level) => String(oathSlotsAt(level)),
      effect: (slots) => tree.oathSlots(Number(slots)),
    }),
    STAMINA_RESEARCH: levelledNode(realm, research.STAMINA_RESEARCH, {
      caption: tree.caption.stamina,
      icon: "stamina",
      name: tree.names.stamina,
      line: tree.lines.stamina(formatExact(nativeRuleConstants.RESEARCH_STEP_STAMINA)),
      figureAt: (level) => formatFigure(board.staminaBar + researchStamina(level)),
      effect: tree.effects.stamina,
    }),
    RATIONS_RESEARCH: levelledNode(realm, research.RATIONS_RESEARCH, {
      caption: tree.caption.rations,
      icon: "wheat",
      name: tree.names.rations,
      line: tree.lines.rations(formatFigure(board.rationStep)),
      figureAt: (level) => formatFigure(Math.max(0, board.wheatPerTroop - level * board.rationStep)),
      effect: tree.effects.rations,
      lower: true,
    }),
    DOCTRINE_RESEARCH: doctrineNode(realm),
    HOMECOMING_RESEARCH: homecomingNode(realm),
    PACK_LOAD_RESEARCH: levelledNode(realm, research.PACK_LOAD_RESEARCH, {
      caption: words.storage,
      icon: "pack-load",
      name: tree.names.packLoad,
      line: tree.lines.packLoad,
      figureAt: (level) =>
        formatPercent(((research.STABLE_STALLS + level) * board.storageStepBps) / 10_000, { signed: true }),
    }),
    ARCHITECTURE_RESEARCH: levelledNode(realm, research.ARCHITECTURE_RESEARCH, {
      caption: words.adjacent,
      icon: "architecture",
      name: tree.names.architecture,
      line: tree.lines.architecture,
      figureAt: (level) =>
        formatPercent((board.supportBps + level * research.ARCHITECTURE_STEP_BPS) / 10_000, { signed: true }),
    }),
    TROOP_CAPACITY_RESEARCH: levelledNode(realm, research.TROOP_CAPACITY_RESEARCH, {
      caption: words.storage,
      icon: "troop-capacity",
      name: tree.names.troopCapacity,
      line: tree.lines.troopCapacity,
      figureAt: (level) => formatPercent((level * board.storageStepBps) / 10_000, { signed: true }),
    }),
  } satisfies Record<ResearchRowName, TreeNode | TreeNode[]>;
  return Object.values(rows).flat();
};

function levelledNode(realm: RealmResearchFacts, row: number, shown: LevelledResearch): TreeNode {
  const rule = realm.rule(row);
  const level = realm.level(row);
  const nextLevel = nextResearchLevel(rule, level);
  const effect = shown.effect ?? String;
  const now = shown.figureAt(level);
  const next = nextLevel === undefined ? undefined : shown.figureAt(nextLevel);
  return {
    key: `row-${row}`,
    row,
    caption: shown.caption,
    era: researchEraForLevel(rule.opensAt(1)),
    icon: shown.icon,
    name: shown.name,
    level,
    lastLevel: rule.lastLevel,
    ...nextPurchase(realm, rule, nextLevel),
    gives: {
      line: shown.line,
      now: effect(now),
      next: next === undefined ? undefined : effect(next),
      lower: shown.lower,
    },
    figure: { now, next },
    leadsTo: [],
  };
}

const bonusAt = (stepBps: number, level: number): string =>
  formatPercent((level * stepBps) / 10_000, { signed: level > 0 });

function doctrineNode(realm: RealmResearchFacts): TreeNode {
  const { names, lines, doctrine } = words.researchTree;
  const { raisedTroop } = realm;
  const at = (level: number) => bonusAt(realm.board.doctrineStepBps, level);
  const node = levelledNode(realm, research.DOCTRINE_RESEARCH, {
    caption: doctrine.kind,
    icon: "map-army",
    name: names.doctrine,
    line: lines.doctrine(at(1)),
    figureAt: at,
  });
  const choice = { raised: raisedTroop, now: at(node.level), next: at(node.level + 1) };
  const raises = raisedTroop && doctrine.raises(choice.now, frontierTroopName(raisedTroop)!);
  return {
    ...node,
    doctrine: choice,
    gives: { line: node.gives.line, now: raises ?? doctrine.none },
  };
}

const ALL_TROOPS_BPS = 10_000;

function homecomingNode(realm: RealmResearchFacts): TreeNode {
  const { names, lines, effects } = words.researchTree;
  const step = realm.board.homecomingStepBps;
  const homeAt = (level: number) => Math.min(ALL_TROOPS_BPS, level * step) / ALL_TROOPS_BPS;
  const whenAllComeHome = Math.ceil(ALL_TROOPS_BPS / step);
  const untilAllComeHome = {
    ...realm,
    rule: (row: number) => ({ ...realm.rule(row), lastLevel: whenAllComeHome }),
  };
  const node = levelledNode(untilAllComeHome, research.HOMECOMING_RESEARCH, {
    caption: words.researchTree.caption.homecoming,
    icon: "map-army",
    name: names.homecoming,
    line: lines.homecoming(bonusAt(step, 1), formatPercent(1)),
    figureAt: (level) => formatPercent(homeAt(level)),
  });
  const { now, next } = node.figure;
  return {
    ...node,
    gives: {
      line: node.gives.line,
      now: next === undefined ? effects.homecoming(now) : now,
      next: next && effects.homecoming(next),
    },
  };
}

export const doctrineEffectLine = (
  { raised, now, next }: NonNullable<TreeNode["doctrine"]>,
  picked: TroopType,
): string => {
  const { doctrine, step } = words.researchTree;
  const gained = doctrine.raises(next, frontierTroopName(picked)!);
  if (raised === null) return step(doctrine.none, gained);
  return step(raised === picked ? now : doctrine.raises(now, frontierTroopName(raised)!), gained);
};

export const doctrineMoveLine = (
  { raised, now, next }: NonNullable<TreeNode["doctrine"]>,
  picked: TroopType | null,
): string | undefined => {
  if (raised === null || picked === null || raised === picked) return undefined;
  return words.researchTree.doctrine.moves(frontierTroopName(raised)!, now, frontierTroopName(picked)!, next);
};

function loreNodes(realm: RealmResearchFacts): TreeNode[] {
  const wellPercent = formatPercent(nativeRuleConstants.WELL_REFILL_PERCENT / 100);
  const { loreNames, loreEffects, caption, loreDescriptions } = words.researchTree;
  const ladder = [
    {
      key: "well",
      site: words.well,
      icon: "well",
      level: research.LORE_WELLS,
      line: loreDescriptions.well(wellPercent),
      now: loreEffects.well(wellPercent),
      action: caption.well(wellPercent),
      loreReward: "stamina",
    },
    {
      key: "shrine",
      site: words.shrine,
      icon: "shrine",
      level: research.LORE_SHRINES,
      line: loreDescriptions.shrine,
      now: loreEffects.shrine,
      action: words.oathPick.title,
      loreReward: "strength",
    },
    {
      key: "spire",
      site: words.spireWord,
      icon: "spire",
      level: research.LORE_SPIRES,
      line: loreDescriptions.spire,
      now: loreEffects.spire,
      action: caption.spire,
      loreReward: "spire",
    },
  ] as const;
  const row = research.LORE_RESEARCH;
  const rule = realm.rule(row);
  const learned = realm.level(row);
  return ladder.map((step, index) => {
    const previous = ladder[index - 1];
    const following = ladder[index + 1];
    const before: Need[] = previous
      ? [
          {
            kind: "node",
            met: learned >= previous.level,
            node: loreNames[previous.key],
            icon: previous.icon,
          },
        ]
      : [];
    const done = learned >= step.level;
    return {
      key: step.key,
      row,
      caption: step.action,
      era: researchEraForLevel(rule.opensAt(step.level)),
      icon: step.icon,
      name: loreNames[step.key],
      level: done ? 1 : 0,
      lastLevel: 1,
      ...nextPurchase(realm, rule, done ? undefined : step.level, before),
      gives: { line: step.line, now: step.now },
      figure: { now: caption.atSite(step.site) },
      loreReward: step.loreReward,
      leadsTo: following ? [following.key] : [],
    };
  });
}

function nextPurchase(
  realm: RealmResearchFacts,
  rule: ResearchRow,
  nextLevel: number | undefined,
  before: Need[] = [],
): Pick<TreeNode, "state" | "nextLevel" | "essence" | "needs"> {
  if (nextLevel === undefined) return { state: "done", needs: [] };
  const essence = Number(rule.essence(nextLevel) / RESOURCE_PRECISION_BIGINT);
  const opensAt = rule.opensAt(nextLevel);
  const castle: Need[] =
    opensAt > 0 ? [{ kind: "castle", met: realm.castleLevel >= opensAt, level: rankName(opensAt) }] : [];
  const needs: Need[] = [
    ...before,
    ...castle,
    { kind: "essence", met: realm.essence >= essence, have: realm.essence, need: essence },
  ];
  return { state: stateOf(needs), nextLevel, essence, needs };
}

const stateOf = (needs: Need[]): NodeState => {
  if (needs.some((need) => !need.met && need.kind !== "essence")) return "locked";
  return needs.every((need) => need.met) ? "ready" : "short";
};

/** The first thing a node waits on: the one line a locked or short node shows, and the step its fix takes. */
export const firstMissing = (node: TreeNode): Need | undefined => node.needs.find((need) => !need.met);

export const needLine = (need: Need): string => {
  switch (need.kind) {
    case "castle":
      return need.met ? words.researchTree.rankMet(need.level) : words.researchTree.needsLevel(need.level);
    case "node":
      return need.met ? need.node : words.researchTree.needsFirst(need.node);
    case "essence":
      return need.met
        ? words.researchTree.held(formatExact(Math.floor(need.have)), formatExact(need.need))
        : words.researchTree.needsEssence(formatExact(need.need));
  }
};

export const readyResearchCount = (nodes: readonly TreeNode[]): number =>
  nodes.filter(({ state }) => state === "ready").length;

export const canResearchNow = (nodes: readonly TreeNode[] | undefined): boolean =>
  nodes !== undefined && readyResearchCount(nodes) > 0;

export const researchActionName = (node: Pick<TreeNode, "name">): string =>
  `${words.researchTree.upgrade} ${node.name}`;

export const researchEffectLine = ({ gives }: Pick<TreeNode, "gives">): string => {
  if (!gives.next) return gives.now;
  const step = words.researchTree.step(gives.now, gives.next);
  return gives.lower ? `${step} ${words.researchTree.less}` : step;
};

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
