import { nextResearchLevel, oathSlotsAt, type ResearchRow } from "@bibliothecadao/eternum";
import { researchStamina } from "@bibliothecadao/eternum/troop-stamina";
import type { IconMeaning } from "@/ui/design-system/icon";
import { words } from "@/ui/design-system/kit/words";
import { nativeResearchConstants as research, nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import {
  formatExact,
  formatFigure,
  formatPercent,
  frontierTroopName,
  rankName,
  REALM_LEVELS,
  type RealmLevels,
  type TroopType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";

/** What the tree reads of a realm and its game, in whole units. */
export interface RealmResearchFacts {
  castleLevel: number;
  essence: number;
  level: (row: number) => number;
  rule: (row: number) => ResearchRow;
  board: {
    outputStepBps: number;
    rationStep: number;
    wheatPerTroop: number;
    troopsPerHour: number;
    staminaBar: number;
    doctrineStepBps: number;
    homecomingStepBps: number;
  };
  raisedTroop: TroopType | null;
}

export type Branch = keyof typeof words.researchTree.branches;
export const RESEARCH_ERAS: readonly RealmLevels[] = REALM_LEVELS.map((_, level) => level);
export const researchEraForLevel = (level: number): RealmLevels =>
  RESEARCH_ERAS[Math.min(RESEARCH_ERAS.length - 1, Math.max(0, level))]!;
export type NodeState = keyof typeof words.researchTree.states;

export type ResearchLinkState = "done" | "ready" | "locked";

export interface ResearchLink {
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
  branch: Branch;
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
  shortEffect: string;
  doctrine?: { raised: TroopType | null; now: string; next: string };
  /** The nodes this one leads to (the tree's lines). */
  leadsTo: string[];
}

type ResearchRowName = Extract<keyof typeof research, `${string}_RESEARCH`>;

interface LevelledResearch {
  branch: Branch;
  icon: IconMeaning;
  name: string;
  line: string;
  figureAt: (level: number) => string;
  effect?: (figure: string) => string;
  short?: (now: string, next?: string) => string;
  lower?: boolean;
}

export const readResearchTree = (realm: RealmResearchFacts): TreeNode[] => {
  const { board } = realm;
  const tree = words.researchTree;
  const outputAt = (level: number) => formatPercent(1 + (level * board.outputStepBps) / 10_000);
  const outputStep = formatPercent(board.outputStepBps / 10_000, { signed: true });
  const rows = {
    FIELDS_RESEARCH: levelledNode(realm, research.FIELDS_RESEARCH, {
      branch: "economy",
      icon: "fields",
      name: tree.names.fields,
      line: tree.lines.fields(outputStep),
      figureAt: outputAt,
    }),
    TOOLS_RESEARCH: levelledNode(realm, research.TOOLS_RESEARCH, {
      branch: "economy",
      icon: "tools",
      name: tree.names.tools,
      line: tree.lines.tools(outputStep),
      figureAt: outputAt,
    }),
    CONSCRIPTION_RESEARCH: levelledNode(realm, research.CONSCRIPTION_RESEARCH, {
      branch: "army",
      icon: "troops",
      name: tree.names.conscription,
      line: tree.lines.conscription(outputStep),
      figureAt: (level) => formatExact((board.troopsPerHour * (10_000 + level * board.outputStepBps)) / 10_000),
      effect: tree.effects.troops,
      short: tree.shortEffects.troops,
    }),
    LORE_RESEARCH: loreNodes(realm),
    OATH_SLOTS_RESEARCH: levelledNode(realm, research.OATH_SLOTS_RESEARCH, {
      branch: "army",
      icon: "strength",
      name: tree.names.oathSlots,
      line: tree.lines.oathSlots(oathSlotsAt(realm.level(research.OATH_SLOTS_RESEARCH))),
      figureAt: (level) => String(oathSlotsAt(level)),
      effect: (slots) => tree.oathSlots(Number(slots)),
      short: tree.shortEffects.oaths,
    }),
    STAMINA_RESEARCH: levelledNode(realm, research.STAMINA_RESEARCH, {
      branch: "army",
      icon: "stamina",
      name: tree.names.stamina,
      line: tree.lines.stamina(formatExact(nativeRuleConstants.RESEARCH_STEP_STAMINA)),
      figureAt: (level) => formatFigure(board.staminaBar + researchStamina(level)),
      effect: tree.effects.stamina,
      short: tree.shortEffects.stamina,
    }),
    RATIONS_RESEARCH: levelledNode(realm, research.RATIONS_RESEARCH, {
      branch: "army",
      icon: "wheat",
      name: tree.names.rations,
      line: tree.lines.rations(formatFigure(board.rationStep)),
      figureAt: (level) => formatFigure(Math.max(0, board.wheatPerTroop - level * board.rationStep)),
      effect: tree.effects.rations,
      short: tree.shortEffects.rations,
      lower: true,
    }),
    DOCTRINE_RESEARCH: doctrineNode(realm),
    HOMECOMING_RESEARCH: homecomingNode(realm),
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
  const short =
    shown.short ?? ((from: string, to?: string) => (to === undefined ? from : words.researchTree.step(from, to)));
  return {
    key: `row-${row}`,
    row,
    branch: shown.branch,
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
    shortEffect: short(now, next),
    leadsTo: [],
  };
}

const bonusAt = (stepBps: number, level: number): string =>
  formatPercent((level * stepBps) / 10_000, { signed: level > 0 });

function doctrineNode(realm: RealmResearchFacts): TreeNode {
  const { names, lines, doctrine, step } = words.researchTree;
  const { raisedTroop } = realm;
  const at = (level: number) => bonusAt(realm.board.doctrineStepBps, level);
  const node = levelledNode(realm, research.DOCTRINE_RESEARCH, {
    branch: "army",
    icon: "troops",
    name: names.doctrine,
    line: lines.doctrine(at(1)),
    figureAt: at,
  });
  const choice = { raised: raisedTroop, now: at(node.level), next: at(node.level + 1) };
  const raises = raisedTroop && doctrine.raises(choice.now, frontierTroopName(raisedTroop)!);
  return {
    ...node,
    doctrine: choice,
    gives: { line: node.gives.line, now: raises ? doctrine.anHour(raises) : doctrine.none },
    shortEffect: raises ?? step(choice.now, choice.next),
  };
}

const ALL_TROOPS_BPS = 10_000;

function homecomingNode(realm: RealmResearchFacts): TreeNode {
  const { names, lines, effects, shortEffects } = words.researchTree;
  const step = realm.board.homecomingStepBps;
  const homeAt = (level: number) => Math.min(ALL_TROOPS_BPS, level * step) / ALL_TROOPS_BPS;
  const whenAllComeHome = Math.ceil(ALL_TROOPS_BPS / step);
  const untilAllComeHome = {
    ...realm,
    rule: (row: number) => ({ ...realm.rule(row), lastLevel: whenAllComeHome }),
  };
  const node = levelledNode(untilAllComeHome, research.HOMECOMING_RESEARCH, {
    branch: "army",
    icon: "troops",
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
    shortEffect: shortEffects.homecoming(next === undefined ? now : formatExact(homeAt(node.level) * 100), next),
  };
}

export const doctrineEffectLine = (
  { raised, now, next }: NonNullable<TreeNode["doctrine"]>,
  picked: TroopType,
): string => {
  const { doctrine, step } = words.researchTree;
  const gained = doctrine.anHour(doctrine.raises(next, frontierTroopName(picked)!));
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
  const wellPercent = formatExact(nativeRuleConstants.WELL_REFILL_PERCENT);
  const { loreEffects, shortEffects, loreDescriptions } = words.researchTree;
  const ladder = [
    {
      key: "well",
      site: words.well,
      icon: "well",
      level: research.LORE_WELLS,
      line: loreDescriptions.well(wellPercent),
      now: loreEffects.well(wellPercent),
      shortEffect: shortEffects.well(wellPercent),
    },
    {
      key: "shrine",
      site: words.shrine,
      icon: "shrine",
      level: research.LORE_SHRINES,
      line: loreDescriptions.shrine,
      now: loreEffects.shrine,
      shortEffect: shortEffects.shrine,
    },
    {
      key: "spire",
      site: words.spireWord,
      icon: "spire",
      level: research.LORE_SPIRES,
      line: loreDescriptions.spire,
      now: loreEffects.spire,
      shortEffect: shortEffects.spire,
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
            node: words.researchTree.lore(previous.site),
            icon: previous.icon,
          },
        ]
      : [];
    const done = learned >= step.level;
    return {
      key: step.key,
      row,
      branch: "castle",
      era: researchEraForLevel(rule.opensAt(step.level)),
      icon: step.icon,
      name: words.researchTree.lore(step.site),
      level: done ? 1 : 0,
      lastLevel: 1,
      ...nextPurchase(realm, rule, done ? undefined : step.level, before),
      gives: { line: step.line, now: step.now },
      figure: { now: step.now },
      shortEffect: step.shortEffect,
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

/** Whether the realm can research anything now: the nav's Research dot. */
export const canResearchNow = (nodes: readonly TreeNode[] | undefined): boolean =>
  nodes?.some(({ state }) => state === "ready") ?? false;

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
