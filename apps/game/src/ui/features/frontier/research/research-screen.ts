import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import type { UiTint } from "@/three/ui/ui-look";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { PRICE_FACES } from "@/ui/design-system/kit/price-faces";
import type { Fix } from "@/ui/design-system/kit/refusal";
import { type Rank, tierNumeral, words } from "@/ui/design-system/kit/words";
import { rankGem } from "@/ui/features/frontier/army/army-parts";
import {
  formatCharge,
  frontierTroopName,
  rankName,
  TROOP_TYPES,
  TroopTier,
  type TroopType,
} from "@bibliothecadao/types";

import {
  type Branch,
  doctrineEffectLine,
  doctrineMoveLine,
  firstMissing,
  type Need,
  needLine,
  type NodeState,
  readResearchLinks,
  RESEARCH_ERAS,
  researchActionName,
  researchEffectLine,
  researchEraForLevel,
  type TreeNode,
} from "./research-tree";

export interface ResearchView {
  nodes: readonly TreeNode[] | null;
  picked: string | null;
  openedOn?: string;
  castleLevel: number;
  form: "phone" | "tablet" | "desktop";
  sending: (node: TreeNode) => boolean;
  fixFor: (need: Need, node: TreeNode) => Fix | undefined;
  pick: (key: string) => void;
  troop: TroopType | null;
  pickTroop: (troop: TroopType) => void;
  research: (node: TreeNode, troop: TroopType | null) => unknown;
  close: () => void;
}

const BRANCH_ICONS: Record<Branch, IconMeaning> = { economy: "farm", army: "barracks", castle: "spire" };
const BRANCHES = Object.keys(words.researchTree.branches) as Branch[];
const EFFECT_TINTS = { ready: "good", done: "gold", short: "muted", locked: "muted" } as const satisfies Record<
  NodeState,
  UiTint
>;
const MOST_PIPS = 5;
const PIP = 16;
const SMALL_ICON = 16;
const GAP = 10;
const LEAST_TREE = 120;

export const researchScreen = (view: ResearchView, space: FrameSpace): UiBox => {
  const { look, width, height } = space;
  if (!view.nodes)
    return researchFrame(view, space, [text(words.researchTree.onItsWay, look.type.body, look.tone.muted)]);
  const [, right, , left] = look.window.bodyPad;
  const inner = width - left - right;
  const choice = choiceOf(view, view.nodes, look);
  const taken = heightWithin(researchFrame(view, space, []), width) + heightWithin(choice, inner) + GAP;
  const tree = column([treeOf(view, view.nodes, inner, look)], {
    key: "research-tree",
    scroll: { maxHeight: Math.max(LEAST_TREE, height - taken) },
    element: { tag: "div", attributes: { "data-research-tree": "" } },
  });
  return researchFrame(view, space, [column([tree, choice], { gap: GAP })]);
};

const researchFrame = (view: ResearchView, { look, width, height }: FrameSpace, body: readonly UiNode[]): UiBox => {
  return kitOf(look).frame({
    title: words.research,
    iconUrl: iconUrl("research"),
    cue: view.form === "desktop" && view.nodes ? legendOf(view.nodes, look) : undefined,
    closing: { label: words.close, iconUrl: iconUrl("close"), close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body,
  });
};

const legendOf = (nodes: readonly TreeNode[], look: HudLook): UiNode[] => {
  const { readyCount, states } = words.researchTree;
  const { chip } = kitOf(look);
  return [
    chip(readyCount(nodes.filter(({ state }) => state === "ready").length), { tint: "good" }),
    chip(states.done, { tint: "gold" }),
    chip(states.locked, { tint: "muted" }),
  ];
};

const treeOf = (view: ResearchView, nodes: readonly TreeNode[], width: number, look: HudLook): UiBox => {
  const current = researchEraForLevel(view.castleLevel);
  const desktop = view.form === "desktop";
  return kitOf(look).tree({
    direction: desktop ? "across" : "down",
    width,
    ranks: RESEARCH_ERAS.map((era) => ({
      key: String(era),
      head: rankHead(era, current, look),
      state: era === current ? "own" : era > current ? "locked" : undefined,
    })),
    lanesHead: text(words.researchTree.branchColumn, look.type.label, look.tone.muted),
    lanes: BRANCHES.map((branch) => ({ key: branch, head: branchHead(branch, look) })),
    cards: nodes.map((node) => ({
      key: node.key,
      rank: String(node.era),
      lane: node.branch,
      card: nodeCard(node, view, look),
    })),
    links: readResearchLinks(nodes),
  });
};

const rankHead = (era: number, current: number, look: HudLook): UiBox => {
  const { type, tone } = look;
  const locked = era > current;
  return row(
    [
      rankGem(look, (era + 1) as Exclude<Rank, 0>, 20),
      text(rankName(era), type.labelStrong, locked ? tone.muted : tone.ink, { lines: 1, shrink: true }),
      era === current && text(words.researchTree.currentEra, type.label, tone.gold, { lines: 1 }),
      locked && image(iconUrl("lock"), 12),
    ],
    { gap: 6, align: "center", pad: [4, 0, 4, 0], element: { tag: "div", attributes: rankMarks(era, current) } },
  );
};

const rankMarks = (era: number, current: number): Record<string, string> => ({
  "data-era": String(era),
  ...(era === current && { "data-current-era": "" }),
  ...(era > current && { "data-era-locked": "" }),
});

const branchHead = (branch: Branch, { type, tone }: HudLook): UiBox =>
  row(
    [
      image(iconUrl(BRANCH_ICONS[branch]), 20),
      column(
        [
          text(words.researchTree.branches[branch], type.strong, tone.gold),
          text(words.researchTree.branchSubtitles[branch], type.label, tone.muted),
        ],
        { grow: 1 },
      ),
    ],
    { gap: 8, align: "center", element: { tag: "div", attributes: { "data-branch-head": branch } } },
  );

const nodeCard = (node: TreeNode, view: ResearchView, look: HudLook): UiBox => {
  const mark = markOf(node);
  const small = view.form === "phone";
  const card = kitOf(look).card({
    title: node.name,
    pictureUrl: iconUrl(node.icon),
    chosen: node.key === view.picked,
    inPanel: true,
    press: () => view.pick(node.key),
    attributes: { "data-node": node.key, "data-state": node.state },
    ...(small
      ? {
          line: node.shortEffect,
          pictureSize: 24,
          corner: mark && image(iconUrl(mark), SMALL_ICON),
          state: node.state === "short" || node.state === "locked" ? ("locked" as const) : ("plain" as const),
        }
      : {
          pictureAt: "side" as const,
          pictureSize: 32,
          foot: cardFoot(node, look),
          state: node.state === "locked" && node.level === 0 ? ("locked" as const) : ("plain" as const),
        }),
  });
  const focusWhen = node.key === view.openedOn ? "opened" : undefined;
  return { ...card, element: { ...card.element!, tip: node.gives.line, focusWhen } };
};

const markOf = ({ state, level }: TreeNode): IconMeaning | undefined => {
  if (state === "done") return "check";
  return state === "locked" && level === 0 ? "lock" : undefined;
};

const cardFoot = (node: TreeNode, look: HudLook): UiBox =>
  column(
    [
      text(researchEffectLine(node), look.type.label, look.tone[EFFECT_TINTS[node.state]], {
        element: { tag: "span", attributes: { "data-research-effect": "" } },
      }),
      levelOf(node, look),
      row([row([cardNeed(node, look)], { grow: 1 }), stateChip(node, look)], { gap: 6, align: "center" }),
    ],
    { gap: 4 },
  );

const cardNeed = (node: TreeNode, look: HudLook): UiNode | undefined => {
  if (node.state === "done") return undefined;
  if (node.state !== "locked") return priceLine(node, look);
  const missing = firstMissing(node);
  return missing && needText(missing, "muted", look);
};

const stateChip = (node: TreeNode, look: HudLook): UiBox => {
  const { states, level, eraBadge } = words.researchTree;
  const chip = kitOf(look).chip;
  if (node.state === "done") return chip(states.done, { tint: "good", iconUrl: iconUrl("check") });
  if (node.state === "ready") return chip(states.ready, { tint: "good" });
  if (node.level > 0) return chip(level(node.level));
  if (firstMissing(node)?.kind === "castle") return chip(eraBadge(tierNumeral((node.era + 1) as Rank)));
  return chip(states[node.state]);
};

const hasPips = ({ lastLevel }: TreeNode): boolean => lastLevel !== undefined && lastLevel <= MOST_PIPS;

const levelOf = (node: TreeNode, look: HudLook): UiNode => {
  const { type, tone } = look;
  const level = words.researchTree.level(node.level);
  if (!hasPips(node)) return text(level, type.label, tone.muted);
  const { bar } = kitOf(look);
  return row(
    [
      bar({
        label: level,
        value: node.level,
        max: node.lastLevel!,
        segment: 1,
        tint: "gold",
        width: PIP * node.lastLevel!,
      }),
    ],
    {
      element: { tag: "span", attributes: { "data-pips": String(node.lastLevel) } },
    },
  );
};

const priceLine = (node: TreeNode, look: HudLook): UiNode | undefined => {
  const { icon, word } = PRICE_FACES.essence;
  const amounts = node.needs.flatMap((need) =>
    need.kind === "essence"
      ? [
          {
            iconUrl: iconUrl(icon!),
            value: formatCharge(need.need),
            label: word,
            short: need.met ? undefined : words.researchTree.states.short,
          },
        ]
      : [],
  );
  return amounts.length > 0 ? kitOf(look).price({ amounts }) : undefined;
};

const NEED_ICONS = { essence: "essence", castle: "realm" } as const satisfies Record<string, IconMeaning>;

const needText = (need: Need, tint: "muted" | "bad", { type, tone }: HudLook): UiBox =>
  row(
    [
      image(iconUrl(need.kind === "node" ? need.icon : NEED_ICONS[need.kind]), SMALL_ICON),
      text(needLine(need), type.label, tone[tint], { shrink: true }),
    ],
    { gap: 4, align: "center", shrink: true, element: { tag: "span", attributes: { "data-lock-reason": "" } } },
  );

const metNeed = (need: Need, { type, tone }: HudLook): UiBox =>
  row([image(iconUrl("check"), SMALL_ICON), text(needLine(need), type.label, tone.muted, { shrink: true })], {
    gap: 4,
    align: "center",
    shrink: true,
    element: { tag: "span", attributes: { "data-met-requirement": "" } },
  });

const choiceOf = (view: ResearchView, nodes: readonly TreeNode[], look: HudLook): UiBox => {
  const node = nodes.find(({ key }) => key === view.picked);
  const inside = node
    ? pickedNode(node, view, look)
    : [
        text(
          words.researchTree.promptPick[view.form === "desktop" ? "desktop" : "phone"],
          look.type.body,
          look.tone.muted,
        ),
      ];
  return column([kitOf(look).rule(), ...inside], {
    gap: 6,
    element: { tag: "div", attributes: { "data-lab": node ? "node-choice" : "node-prompt" } },
  });
};

const pickedNode = (node: TreeNode, view: ResearchView, look: HudLook): UiNode[] => {
  const { type, tone } = look;
  const { level, states } = words.researchTree;
  const { doctrine } = node;
  const effect = doctrine && view.troop ? doctrineEffectLine(doctrine, view.troop) : researchEffectLine(node);
  const moves = doctrine && doctrineMoveLine(doctrine, view.troop);
  const summary = [node.name, !hasPips(node) && level(node.level), effect].filter(Boolean).join(" · ");
  const done = node.state === "done";
  return [
    text(summary, type.strong, tone.ink, { element: { tag: "span", attributes: { "data-choice-summary": "" } } }),
    text(node.gives.line, type.label, tone.muted, {
      element: { tag: "span", attributes: { "data-choice-description": "" } },
    }),
    ...(doctrine ? [troopPick(view, look)] : []),
    ...(moves ? [kitOf(look).notice({ tint: "warn", line: moves })] : []),
    row(
      [
        row(
          done
            ? [text(states.done, type.strong, tone.good)]
            : [priceLine(node, look), ...needsOf(node, look), waitsForTroop(node, view) && pickFirst(look)],
          {
            grow: 1,
            gap: 8,
            wrap: true,
            align: "center",
          },
        ),
        !done && row(verbsOf(node, view, look), { gap: 8, align: "center" }),
      ],
      { gap: 8, align: "center", element: { tag: "div", attributes: { "data-research-footer": "" } } },
    ),
  ];
};

const waitsForTroop = ({ doctrine, state }: TreeNode, { troop }: ResearchView): boolean =>
  doctrine !== undefined && state === "ready" && troop === null;

const pickFirst = ({ type, tone }: HudLook): UiNode =>
  text(words.researchTree.doctrine.pick, type.label, tone.bad, {
    element: { tag: "span", attributes: { "data-lock-reason": "" } },
  });

const troopPick = ({ troop, pickTroop }: ResearchView, look: HudLook): UiBox =>
  kitOf(look).tabs<TroopType>({
    label: words.researchTree.doctrine.kind,
    chosen: troop,
    choose: pickTroop,
    choices: TROOP_TYPES.map((kind) => ({
      key: kind,
      label: frontierTroopName(kind)!,
      iconUrl: iconUrl(troopMeaning({ category: kind, tier: TroopTier.T1 })),
    })),
  });

const needsOf = (node: TreeNode, look: HudLook): UiNode[] =>
  node.needs.flatMap((need) => {
    if (need.kind === "essence") return [];
    if (!need.met) return [needText(need, "bad", look)];
    return node.branch === "castle" && need.kind === "castle" ? [metNeed(need, look)] : [];
  });

const verbsOf = (node: TreeNode, view: ResearchView, look: HudLook): UiNode[] => {
  const missing = firstMissing(node);
  const fix = node.state === "ready" || !missing ? undefined : view.fixFor(missing, node);
  const upgrade = kitOf(look).button(
    words.researchTree.upgrade,
    () => view.research(node, node.doctrine ? view.troop : null),
    {
      kind: "primary",
      disabled: node.state !== "ready" || waitsForTroop(node, view),
      busy: view.sending(node) ? words.researching : undefined,
    },
  );
  return [
    ...(fix ? [kitOf(look).button(fix.word, fix.onFix, { iconUrl: fix.icon && iconUrl(fix.icon) })] : []),
    { ...upgrade, element: { ...upgrade.element!, label: researchActionName(node) } },
  ];
};
