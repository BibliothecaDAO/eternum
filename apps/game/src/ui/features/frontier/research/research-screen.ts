import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { reasonLine } from "@/ui/design-system/kit/reasons";
import type { Fix } from "@/ui/design-system/kit/refusal";
import { type Rank, words } from "@/ui/design-system/kit/words";
import { rankGem } from "@/ui/features/frontier/army/army-parts";
import { frontierTroopName, rankName, TROOP_TYPES, TroopTier, type TroopType } from "@bibliothecadao/types";

import { compactMarkUrl } from "../frame/silhouettes";
import { pricesOf } from "../sites/site-card-screen";
import { isPrice, type PerHour, researchPrices, researchReason } from "./research-reason";
import {
  doctrineEffectLine,
  doctrineMoveLine,
  firstMissing,
  type Need,
  needLine,
  readResearchLinks,
  readyResearchCount,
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
  sending: (node: TreeNode) => boolean;
  fixFor: (need: Need, node: TreeNode) => Fix | undefined;
  perHour: PerHour;
  pick: (key: string) => void;
  troop: TroopType | null;
  pickTroop: (troop: TroopType) => void;
  research: (node: TreeNode, troop: TroopType | null) => unknown;
  close: () => void;
}

const FEW_LEVELS = 5;
const SMALL_ICON = 16;
const TROOP_ICON = 22;
const TROOP_GAP = 4;

export const researchScreen = (view: ResearchView, { look, width, height }: FrameSpace): UiBox => {
  const [, right, , left] = look.window.bodyPad;
  const { nodes } = view;
  const body = nodes
    ? column([treeOf(view, nodes, width - left - right, look)], {
        key: "research-tree",
        element: { tag: "div", attributes: { "data-research-tree": "" } },
      })
    : text(words.researchTree.onItsWay, look.type.body, look.tone.muted);
  const { frame, read } = kitOf(look);
  return frame({
    title: words.research,
    context: nodes
      ? row(
          [
            !look.phone && read(words.research, "title"),
            text(words.researchTree.ready(readyResearchCount(nodes)), look.type.strong, look.tone.gold),
          ],
          { gap: 12, align: "center" },
        )
      : undefined,
    closing: { label: words.close, close: view.close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "" },
    body: [body],
    note: nodes ? choiceOf(view, nodes, look) : undefined,
  });
};

const treeOf = (view: ResearchView, nodes: readonly TreeNode[], width: number, look: HudLook): UiBox => {
  const current = researchEraForLevel(view.castleLevel);
  const lanes = ["first", "second"] as const;
  const counts = new Map<number, number>();
  const laneFor = (node: TreeNode) => {
    if (node.loreReward) return "lore";
    const count = counts.get(node.era) ?? 0;
    counts.set(node.era, count + 1);
    return lanes[count % lanes.length]!;
  };
  return kitOf(look).tree({
    width,
    ranks: RESEARCH_ERAS.map((era) => ({
      key: String(era),
      head: rankHead(era, current, look),
      state: era === current ? "own" : era > current ? "locked" : undefined,
    })),
    lanes: [...lanes, "lore"],
    cards: nodes.map((node) => ({
      key: node.key,
      rank: String(node.era),
      lane: laneFor(node),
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
      text(rankName(era), type.caps, locked ? tone.muted : tone.gold, { lines: 1, shrink: true }),
      era === current && text(words.researchTree.currentEra, type.label, tone.good, { lines: 1 }),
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

const nodeCard = (node: TreeNode, view: ResearchView, look: HudLook): UiBox => {
  const mark = markOf(node);
  const card = kitOf(look).card({
    title: node.name,
    pictureUrl: compactMarkUrl(node.icon),
    chosen: node.key === view.picked,
    press: () => view.pick(node.key),
    attributes: { "data-node": node.key, "data-state": node.state },
    foot: researchFoot(node, look),
    pictureAt: "compact",
    vivid: true,
    corner: mark && image(iconUrl(mark), SMALL_ICON),
    state: node.state === "done" ? "own" : node.state === "locked" ? "locked" : "plain",
  });
  const focusWhen = node.key === view.openedOn ? "opened" : undefined;
  return {
    ...card,
    element: {
      ...card.element!,
      tip: node.gives.line,
      focusWhen,
      showWhen: node.key === view.picked ? node.key : undefined,
    },
  };
};

const researchFoot = (node: TreeNode, look: HudLook): UiBox => {
  const { type, tone } = look;
  const { now, next } = node.figure;
  const centered = { align: "center", lines: 1, leastSize: 10, shrink: true } as const;
  const line = { gap: 2, align: "center", justify: "center" } as const;
  const after = next && words.researchTree.reaches(next);
  const effect = node.loreReward
    ? row(
        [
          image(compactMarkUrl(node.loreReward), 14),
          text(node.caption, type.labelStrong, tone.good, { ...centered, lines: 2 }),
        ],
        line,
      )
    : text(node.caption, type.label, tone.ink, { ...centered, lines: 2 });
  return column(
    [
      row(
        [
          text(now, type.label, after ? tone.muted : tone.ink, { ...centered, lines: after ? 1 : 2 }),
          after && text(after, type.strong, tone.good, centered),
        ],
        line,
      ),
      effect,
      cardStatus(node, look),
    ],
    { align: "center", gap: 2 },
  );
};

const cardStatus = (node: TreeNode, look: HudLook): UiNode | undefined => {
  if (node.state === "ready" || node.state === "short") return priceLine(node, look);
  const done = node.state === "done";
  const need = firstMissing(node);
  const reason =
    need?.kind === "castle" ? need.level : need?.kind === "node" ? need.node : words.researchTree.oathLocked;
  return text(
    done ? words.researchTree.states.done : reason,
    look.type.label,
    done ? look.tone.good : look.tone.muted,
    { lines: 2, align: "center", leastSize: 10 },
  );
};

const markOf = ({ state, level }: TreeNode): IconMeaning | undefined => {
  if (state === "done") return "check";
  return state === "locked" && level === 0 ? "lock" : undefined;
};

const hasFewLevels = ({ lastLevel }: TreeNode): boolean => lastLevel !== undefined && lastLevel <= FEW_LEVELS;

const priceLine = (node: TreeNode, look: HudLook): UiNode | undefined =>
  node.needs.some(isPrice) ? pricesOf(researchPrices(node), look) : undefined;

const NEED_ICONS = { essence: "essence", castle: "realm" } as const satisfies Record<string, IconMeaning>;

const openNeed = (need: Need, reason: string, { type, tone }: HudLook): UiBox =>
  row(
    [
      image(need.kind === "node" ? compactMarkUrl(need.icon) : iconUrl(NEED_ICONS[need.kind]), SMALL_ICON),
      text(reason, type.label, tone.bad, { shrink: true }),
    ],
    { gap: 4, align: "center", shrink: true, element: { tag: "span", attributes: { "data-lock-reason": "" } } },
  );

const choiceOf = (view: ResearchView, nodes: readonly TreeNode[], look: HudLook): UiBox | undefined => {
  const node = nodes.find(({ key }) => key === view.picked);
  if (!node) return undefined;
  return column(pickedNode(node, view, look), {
    gap: 6,
    element: { tag: "div", attributes: { "data-lab": "node-choice" } },
  });
};

const pickedNode = (node: TreeNode, view: ResearchView, look: HudLook): UiNode[] => {
  const { type, tone } = look;
  const { level, states } = words.researchTree;
  const { doctrine } = node;
  const effect = doctrine && view.troop ? doctrineEffectLine(doctrine, view.troop) : researchEffectLine(node);
  const moves = doctrine && doctrineMoveLine(doctrine, view.troop);
  const summary = [node.name, !node.gives.next && !hasFewLevels(node) && level(node.level), effect]
    .filter(Boolean)
    .join(" · ");
  const done = node.state === "done";
  return [
    row(
      [
        image(compactMarkUrl(node.icon), 40),
        column(
          [
            text(summary, type.strong, tone.gold, {
              element: { tag: "span", attributes: { "data-choice-summary": "" } },
            }),
            text(node.gives.line, type.label, tone.ink, {
              element: { tag: "span", attributes: { "data-choice-description": "" } },
            }),
          ],
          { grow: 1, gap: 2 },
        ),
      ],
      { gap: 10, align: "center" },
    ),
    ...(doctrine ? [troopPick(view, look)] : []),
    ...(moves ? [kitOf(look).notice({ tint: "warn", line: moves })] : []),
    column(
      done
        ? [text(states.done, type.strong, tone.good)]
        : [
            ...reasonsOf(node, view, look),
            waitsForTroop(node, view) && pickFirst(look),
            row([priceLine(node, look), wayOn(node, view, look)], { gap: 12, align: "center" }),
          ],
      { gap: 6, element: { tag: "div", attributes: { "data-research-footer": "" } } },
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
  row(
    TROOP_TYPES.map((kind) => troopChoice(kind, kind === troop, pickTroop, look)),
    {
      gap: TROOP_GAP,
      grow: 1,
      element: { tag: "div", label: words.researchTree.doctrine.kind, attributes: { role: "group" } },
    },
  );

const troopChoice = (kind: TroopType, chosen: boolean, pick: (troop: TroopType) => void, look: HudLook): UiBox => {
  const name = frontierTroopName(kind)!;
  return kitOf(look).panel({
    face: "quiet",
    chosen,
    key: kind,
    grow: 1,
    pad: [6, 4, 8, 4],
    label: name,
    press: () => pick(kind),
    voice: "tab",
    attributes: { "aria-pressed": String(chosen) },
    body: [
      column(
        [
          image(iconUrl(troopMeaning({ category: kind, tier: TroopTier.T1 })), TROOP_ICON),
          text(name, look.type.labelStrong, look.tone.ink, { lines: 1 }),
        ],
        { gap: 2, align: "center" },
      ),
    ],
  });
};

const reasonsOf = (node: TreeNode, { perHour }: ResearchView, look: HudLook): UiNode[] => {
  const missing = node.needs.filter((need) => !need.met && (node.state === "short" || !isPrice(need)));
  const met = node.needs.filter((need) => need.met && need.kind === "castle" && node.loreReward !== undefined);
  return [
    ...missing.map((need) => openNeed(need, reasonLine(researchReason(need, perHour)), look)),
    ...met.map((need) => metNeed(need, look)),
  ];
};

const metNeed = (need: Need, { type, tone }: HudLook): UiBox =>
  row([image(iconUrl("check"), SMALL_ICON), text(needLine(need), type.label, tone.muted, { shrink: true })], {
    gap: 4,
    align: "center",
    shrink: true,
    element: { tag: "span", attributes: { "data-met-requirement": "" } },
  });

const wayOn = (node: TreeNode, view: ResearchView, look: HudLook): UiBox => {
  const { button } = kitOf(look);
  const missing = firstMissing(node);
  const fix = missing && view.fixFor(missing, node);
  if (fix) return button(fix.word, fix.onFix, { grow: 1, iconUrl: fix.icon && iconUrl(fix.icon) });
  const upgrade = button(words.researchTree.upgrade, () => view.research(node, node.doctrine ? view.troop : null), {
    grow: 1,
    kind: "primary",
    disabled: node.state !== "ready" || waitsForTroop(node, view),
    busy: view.sending(node) ? words.researching : undefined,
  });
  return { ...upgrade, element: { ...upgrade.element!, label: researchActionName(node) } };
};
