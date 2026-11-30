import "./research-tree.css";

import { cn } from "@/ui/design-system/atoms/lib/utils";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import {
  HudActions,
  HudButton,
  HudCard,
  HudPage,
  HudPrice,
  HudRanked,
  HudTier,
} from "@/ui/design-system/kit/hud-elements";
import { useHudLayout, useHudTablet } from "@/hooks/helpers/use-compact-hud";
import type { Fix } from "@/ui/design-system/kit/refusal";
import { RESEARCH, RESEARCH_TREE, RESEARCHING, type Rank, tierNumeral } from "@/ui/design-system/kit/words";
import { formatAmount, rankName } from "@bibliothecadao/types";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type Branch,
  firstMissing,
  type Need,
  needLine,
  type NodeState,
  readResearchLinks,
  RESEARCH_ERAS,
  researchActionName,
  researchEffectLine,
  researchEraForLevel,
  type ResearchLink,
  type TreeNode,
} from "./research-tree";

export const ResearchPanel = ({
  nodes,
  picked,
  onPick,
  sending,
  fixFor,
  onResearch,
  onClose,
  castleLevel,
}: {
  nodes: readonly TreeNode[];
  picked: string | null;
  onPick: (key: string | null) => void;
  sending: ReadonlySet<number>;
  fixFor: (need: Need, node: TreeNode) => Fix | undefined;
  onResearch: (node: TreeNode) => unknown;
  onClose: () => void;
  castleLevel: number;
}) => {
  const node = picked === null ? undefined : nodes.find(({ key }) => key === picked);
  const links = useMemo(() => readResearchLinks(nodes), [nodes]);
  const readyCount = useMemo(() => nodes.filter((item) => item.state === "ready").length, [nodes]);
  const currentEra = researchEraForLevel(castleLevel);

  return (
    <HudPage
      label={RESEARCH}
      icon="research"
      fills
      cue={<ResearchHeaderCue readyCount={readyCount} />}
      bodyClassName="research-page-body"
      onClose={onClose}
    >
      <ResearchTreeCanvas
        nodes={nodes}
        links={links}
        currentEra={currentEra}
        pickedKey={node?.key ?? null}
        onPick={(key) => onPick(key)}
      />
      {node ? (
        <NodeActionBar
          key={node.key}
          node={node}
          sending={sending.has(node.row)}
          fix={(need) => fixFor(need, node)}
          onResearch={() => onResearch(node)}
        />
      ) : (
        <div className="research-bar-idle">{RESEARCH_TREE.promptPick}</div>
      )}
    </HudPage>
  );
};

const ResearchHeaderCue = ({ readyCount }: { readyCount: number }) => (
  <span className="research-head__cue">
    <span className="research-legend" aria-hidden="true">
      <span className="research-legend__item">
        <span className="research-legend__dot" data-state="ready" />
        <span>{RESEARCH_TREE.readyCount(readyCount)}</span>
      </span>
      <span className="research-legend__item">
        <span className="research-legend__dot" data-state="done" />
        <span>{RESEARCH_TREE.states.done}</span>
      </span>
      <span className="research-legend__item">
        <span className="research-legend__dot" data-state="locked" />
        <span>{RESEARCH_TREE.states.locked}</span>
      </span>
    </span>
  </span>
);

const ResearchTreeCanvas = ({
  nodes,
  links,
  currentEra,
  pickedKey,
  onPick,
}: {
  nodes: readonly TreeNode[];
  links: readonly ResearchLink[];
  currentEra: number;
  pickedKey: string | null;
  onPick: (key: string) => void;
}) => {
  const desktop = useHudLayout() === "desktop";
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<MeasuredLinks | null>(null);
  const [scrollMore, setScrollMore] = useState(false);

  const updateScrollCue = () => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    setScrollMore(scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight > 4);
  };

  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const update = () => {
      setMeasured(measureResearchLinks(canvas, links));
      updateScrollCue();
    };
    update();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (scroll) observer?.observe(scroll);
    observer?.observe(canvas);
    for (const nodeEl of canvas.querySelectorAll("[data-node]")) observer?.observe(nodeEl);
    return () => observer?.disconnect();
  }, [nodes, links, pickedKey, desktop]);

  return (
    <div className="research-tree-viewport" data-scroll-more={scrollMore || undefined}>
      <div ref={scrollRef} className="research-tree-scroll overflow-y-auto" onScroll={updateScrollCue}>
        <div ref={canvasRef} className="research-tree-canvas" data-research-tree>
          <div className="research-tree__backdrop" aria-hidden="true">
            <div className="research-tree__backdrop-rail" />
            {RESEARCH_ERAS.map((era) => (
              <div
                key={era}
                className="research-tree__backdrop-era"
                data-current-era={currentEra === era ? "" : undefined}
              />
            ))}
          </div>
          {measured && measured.paths.length > 0 && <ResearchLinksSvg measured={measured} />}
          {desktop ? (
            <>
              <div className="research-tree__eras" data-research-eras>
                <div className="research-era-rail-label">{RESEARCH_TREE.branchColumn}</div>
                {RESEARCH_ERAS.map((era) => (
                  <EraHeading key={era} era={era} currentEra={currentEra} />
                ))}
              </div>
              <div className="research-tree__tracks">
                {BRANCHES.map((branch) => {
                  const branchNodes = nodes.filter((item) => item.branch === branch);
                  if (branchNodes.length === 0) return null;
                  return (
                    <ResearchTrack
                      key={branch}
                      branch={branch}
                      nodes={branchNodes}
                      pickedKey={pickedKey}
                      onPick={onPick}
                    />
                  );
                })}
              </div>
            </>
          ) : (
            <ResearchMobileTree nodes={nodes} currentEra={currentEra} pickedKey={pickedKey} onPick={onPick} />
          )}
        </div>
      </div>
    </div>
  );
};

const EraHeading = ({ era, currentEra, compact = false }: { era: number; currentEra: number; compact?: boolean }) => {
  const locked = era > currentEra;
  return (
    <div
      className="research-era-head"
      data-era={era}
      data-current-era={currentEra === era ? "" : undefined}
      data-era-locked={locked ? "" : undefined}
    >
      <HudTier tier={(era + 1) as Rank} size={compact ? "line" : undefined} />
      <span className="research-era-head__name">{rankName(era)}</span>
      {currentEra === era && <span className="research-era-head__current">{RESEARCH_TREE.currentEra}</span>}
      {locked && (
        <span className="research-era-head__lock" aria-hidden="true">
          <Icon name="lock" size={12} />
        </span>
      )}
    </div>
  );
};

const ResearchMobileTree = ({
  nodes,
  currentEra,
  pickedKey,
  onPick,
}: {
  nodes: readonly TreeNode[];
  currentEra: number;
  pickedKey: string | null;
  onPick: (key: string) => void;
}) => (
  <>
    <div className="research-mobile-branches">
      {BRANCHES.map((branch) => (
        <div key={branch} className="research-track__head" data-branch-head={branch}>
          <span className="research-track__labels">
            <span className="research-track__title">{RESEARCH_TREE.branches[branch]}</span>
          </span>
        </div>
      ))}
    </div>
    <div className="research-mobile-eras" data-research-eras>
      {RESEARCH_ERAS.map((era) => {
        const eraNodes = nodes.filter((item) => item.era === era);
        if (eraNodes.length === 0) return null;
        const locked = era > currentEra;
        return (
          <section
            key={era}
            className="research-era-band"
            data-era-band={era}
            data-current-era={currentEra === era ? "" : undefined}
            data-era-locked={locked ? "" : undefined}
          >
            <EraHeading era={era} currentEra={currentEra} compact />
            <div className="research-era-band__cols">
              {BRANCHES.map((branch) => (
                <div key={branch} className="research-era-cell" data-branch={branch} data-era-cell={era}>
                  {eraNodes
                    .filter((item) => item.branch === branch)
                    .map((item) => (
                      <TreeNodeCard
                        key={item.key}
                        node={item}
                        picked={item.key === pickedKey}
                        onPick={() => onPick(item.key)}
                      />
                    ))}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  </>
);

const ResearchTrack = ({
  branch,
  nodes,
  pickedKey,
  onPick,
}: {
  branch: Branch;
  nodes: readonly TreeNode[];
  pickedKey: string | null;
  onPick: (key: string) => void;
}) => (
  <section className="research-track" data-branch={branch}>
    <div className="research-track__head" data-branch-head={branch}>
      <span className="research-track__icon">
        <Icon name={BRANCH_ICONS[branch]} size={20} />
      </span>
      <span className="research-track__labels">
        <span className="research-track__title">{RESEARCH_TREE.branches[branch]}</span>
        <span className="research-track__subtitle">{RESEARCH_TREE.branchSubtitles[branch]}</span>
      </span>
    </div>
    {RESEARCH_ERAS.map((era) => {
      const cellNodes = nodes.filter((item) => item.era === era);
      return (
        <div key={era} className="research-era-cell" data-era-cell={era}>
          {cellNodes.map((item) => (
            <TreeNodeCard key={item.key} node={item} picked={item.key === pickedKey} onPick={() => onPick(item.key)} />
          ))}
        </div>
      );
    })}
  </section>
);

const TreeNodeCard = ({ node, picked, onPick }: { node: TreeNode; picked: boolean; onPick: () => void }) => {
  const slotRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (picked) slotRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [picked]);
  const layout = useHudLayout();
  const tablet = useHudTablet();
  const richCard = layout === "desktop" || tablet;
  const mark = nodeMark(node);
  const look = STATE_LOOK[node.state];
  const missing = firstMissing(node);
  const price = node.needs.filter(isPrice);

  if (!richCard)
    return (
      <div ref={slotRef} className="research-node-slot">
        <ResearchTile node={node} picked={picked} onPick={onPick} />
      </div>
    );
  return (
    <div ref={slotRef} className="research-node-slot">
      <button
        type="button"
        data-node={node.key}
        data-state={node.state}
        data-selected={picked || undefined}
        data-tip={node.branch === "castle" ? node.gives.line : undefined}
        aria-pressed={picked}
        className="ui-pick research-node"
        onClick={onPick}
      >
        <div className="research-node__head">
          <span className="research-node__icon">
            <Icon name={node.icon} size={32} />
            {mark && (
              <span className="research-node__mark" data-tone={mark} aria-hidden="true">
                <Icon name={MARK_ICON[mark]} size={11} />
              </span>
            )}
          </span>
          <div className="research-node__body">
            <span className={cn("research-node__title", look.text)}>{node.name}</span>
            <span data-research-effect className={cn("research-node__delta tabular-nums", EFFECT_TONE[node.state])}>
              <HudRanked words={researchEffectLine(node)} />
            </span>
            <TierPips node={node} />
          </div>
        </div>
        <div className="research-node__foot">
          <span className="research-node__foot-left">
            {node.state === "done" ? (
              <span className="research-node__unlocked">
                <Icon name="check" size={11} />
                <span>{RESEARCH_TREE.unlocked}</span>
              </span>
            ) : node.state === "ready" || node.state === "short" ? (
              <HudPrice
                size="sm"
                prices={price
                  .filter((need) => need.need > 0)
                  .map((need) => ({ of: need.kind, amount: need.need, short: !need.met }))}
              />
            ) : (
              missing && (
                <span data-lock-reason className="research-node__reason">
                  <Icon name={needIcon(missing)} size={12} />
                  <span>{needLine(missing)}</span>
                </span>
              )
            )}
          </span>
          <NodeBadge node={node} missing={missing} />
        </div>
      </button>
    </div>
  );
};

const ResearchTile = ({ node, picked, onPick }: { node: TreeNode; picked: boolean; onPick: () => void }) => {
  const mark = nodeMark(node);
  return (
    <HudCard
      size="sm"
      title={node.name}
      picture={<Icon name={node.icon} size={24} />}
      detail={
        <span data-research-effect-short className={cn("tabular-nums", EFFECT_TONE[node.state])}>
          {node.shortEffect}
        </span>
      }
      corner={mark && <Icon name={MARK_ICON[mark]} size={16} />}
      selected={picked}
      data-node={node.key}
      data-state={node.state}
      data-tip={node.branch === "castle" ? node.gives.line : undefined}
      data-locked={node.state === "short" || node.state === "locked" || undefined}
      onClick={onPick}
    />
  );
};

type NodeMark = "done" | "locked";

const MARK_ICON: Record<NodeMark, IconMeaning> = { done: "check", locked: "lock" };

const nodeMark = (node: TreeNode): NodeMark | undefined =>
  node.state === "done" ? "done" : node.state === "locked" && node.tier === 0 ? "locked" : undefined;

const NodeBadge = ({ node, missing }: { node: TreeNode; missing: Need | undefined }) => {
  if (node.state === "ready") return <StatePill word={RESEARCH_TREE.states.ready} tone="ready" />;
  if (node.state === "done") return <StatePill word={RESEARCH_TREE.states.done} tone="done" />;
  if (node.tier > 0) return <HudTier tier={node.tier as Rank} size="line" />;
  if (missing?.kind === "level" && node.era > 0)
    return <StatePill word={RESEARCH_TREE.eraBadge(tierNumeral((node.era + 1) as Rank))} tone="calm" />;
  return <StatePill word={RESEARCH_TREE.states[node.state]} tone="calm" />;
};

const StatePill = ({ word, tone }: { word: string; tone: "ready" | "done" | "calm" }) => (
  <span className="research-state-pill" data-badge-tone={tone}>
    {word}
  </span>
);

const TierPips = ({ node }: { node: TreeNode }) => (
  <span className="research-pips" data-pips={node.maxTier} aria-hidden="true">
    {Array.from({ length: node.maxTier }, (_, index) => (
      <span
        key={index}
        className="research-pip"
        data-filled={index < node.tier || undefined}
        data-next={index === node.tier && node.state === "ready" ? "" : undefined}
      />
    ))}
  </span>
);

type MeasuredLink = {
  key: string;
  state: ResearchLink["state"];
  d: string;
  midX: number;
  midY: number;
};

type MeasuredLinks = {
  width: number;
  height: number;
  paths: MeasuredLink[];
};

const measureResearchLinks = (canvas: HTMLDivElement, links: readonly ResearchLink[]): MeasuredLinks | null => {
  const rootRect = canvas.getBoundingClientRect();
  if (rootRect.width === 0 || rootRect.height === 0) return null;
  const paths: MeasuredLink[] = [];
  for (const link of links) {
    const fromEl = canvas.querySelector(`[data-node="${link.from}"]`);
    const toEl = canvas.querySelector(`[data-node="${link.to}"]`);
    if (!fromEl || !toEl) continue;
    const from = fromEl.getBoundingClientRect();
    const to = toEl.getBoundingClientRect();
    const horizontal = to.left >= from.right - 4;
    if (horizontal) {
      const x1 = from.right - rootRect.left;
      const y1 = from.top + from.height / 2 - rootRect.top;
      const x2 = to.left - rootRect.left;
      const y2 = to.top + to.height / 2 - rootRect.top;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      paths.push({
        key: link.key,
        state: link.state,
        d: `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`,
        midX,
        midY,
      });
    } else {
      const x1 = from.left + from.width / 2 - rootRect.left;
      const y1 = from.bottom - rootRect.top;
      const x2 = to.left + to.width / 2 - rootRect.left;
      const y2 = to.top - rootRect.top;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      paths.push({
        key: link.key,
        state: link.state,
        d: `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`,
        midX,
        midY,
      });
    }
  }
  return { width: rootRect.width, height: rootRect.height, paths };
};

const ResearchLinksSvg = ({ measured }: { measured: MeasuredLinks }) => (
  <svg
    className="research-tree__links"
    viewBox={`0 0 ${measured.width} ${measured.height}`}
    aria-hidden="true"
    data-research-links
  >
    {measured.paths.map((link) => (
      <g key={link.key}>
        <path className="research-link" data-link={link.key} data-link-state={link.state} d={link.d} />
        {link.state !== "locked" && (
          <circle className="research-link-dot" data-link-state={link.state} cx={link.midX} cy={link.midY} r={4} />
        )}
      </g>
    ))}
  </svg>
);

const STATE_LOOK: Record<NodeState, { icon?: IconMeaning; frame: string; text: string }> = {
  done: { icon: "check", frame: "border-hud-line bg-hud-well", text: "text-hud-ink" },
  ready: { icon: "research", frame: "border-hud-good bg-hud-chosen", text: "text-hud-ink" },
  short: { frame: "border-hud-line", text: "text-hud-ink" },
  locked: { icon: "lock", frame: "border-hud-divider opacity-60", text: "research-node__title--locked" },
};

const BRANCH_ICONS: Record<Branch, IconMeaning> = { economy: "farm", army: "barracks", castle: "spire" };
const BRANCHES = Object.keys(RESEARCH_TREE.branches) as Branch[];

export const NodeTile = ({ node, onPick }: { node: TreeNode; onPick: () => void }) => {
  const look = STATE_LOOK[node.state];
  return (
    <button
      type="button"
      onClick={onPick}
      data-tip={tileTip(node)}
      data-node={node.key}
      data-state={node.state}
      className={cn(
        "relative flex flex-col items-center gap-0.5 rounded-md border px-1 py-1 text-center",
        node.state === "locked" && node.tier > 0 ? "border-hud-divider" : look.frame,
      )}
    >
      <Icon name={node.icon} size={24} />
      <span className={cn("break-words text-hud-label leading-tight", look.text)}>{node.name}</span>
      {look.icon && (
        <span className="absolute right-0.5 top-0.5">
          <Icon name={look.icon} size={12} />
        </span>
      )}
    </button>
  );
};

const tileTip = (node: TreeNode) =>
  `${node.name} · ${node.state === "done" ? RESEARCH_TREE.states.done : RESEARCH_TREE.price(formatAmount(node.price?.essence))}`;

const NodeActionBar = ({
  node,
  sending,
  fix,
  onResearch,
}: {
  node: TreeNode;
  sending: boolean;
  fix: (need: Need) => Fix | undefined;
  onResearch: () => void;
}) => {
  const missing = firstMissing(node);
  const fixing = missing && fix(missing);
  const price = node.state === "done" ? [] : node.needs.filter(isPrice);
  const unmetNeeds = node.state === "done" ? [] : node.needs.filter((need) => !need.met && !isPrice(need));
  const metRankNeeds =
    node.state === "done" || node.branch !== "castle"
      ? []
      : node.needs.filter((need): need is Extract<Need, { kind: "level" }> => need.kind === "level" && need.met);
  return (
    <div data-lab="node-choice" className="research-bar" data-fix={node.state !== "ready" && fixing ? "" : undefined}>
      <span data-choice-summary className="research-bar__name">
        {node.name}
        {" · "}
        <HudRanked words={researchEffectLine(node)} />
      </span>
      {node.branch === "castle" && (
        <span data-choice-description className="research-bar__desc">
          {node.gives.line}
        </span>
      )}
      <div data-research-footer className="research-bar__footer">
        <span className="research-bar__meta">
          {price.length > 0 && (
            <HudPrice prices={price.map((need) => ({ of: need.kind, amount: need.need, short: !need.met }))} />
          )}
          {node.state === "done" && <span className="text-hud-good">{RESEARCH_TREE.states.done}</span>}
          {unmetNeeds.map((need) => (
            <span key={needKey(need)} data-lock-reason className="research-bar__reason text-hud-bad">
              <Icon name={needIcon(need)} size={16} />
              <span>{needLine(need)}</span>
            </span>
          ))}
          {metRankNeeds.map((need) => (
            <span key={needKey(need)} data-met-requirement className="research-bar__reason research-bar__reason--met">
              <Icon name="check" size={14} />
              <span>{needLine(need)}</span>
            </span>
          ))}
        </span>
        {node.state !== "done" && (
          <HudActions className="research-bar__verbs">
            {node.state !== "ready" && fixing && (
              <HudButton kind="secondary" icon={fixing.icon} onClick={fixing.onFix}>
                {fixing.word}
              </HudButton>
            )}
            <HudButton
              kind="primary"
              disabled={node.state !== "ready"}
              busy={sending ? RESEARCHING : undefined}
              aria-label={researchActionName(node)}
              onClick={onResearch}
            >
              {RESEARCH_TREE.upgrade}
            </HudButton>
          </HudActions>
        )}
      </div>
    </div>
  );
};

const needKey = (need: Need): string => {
  switch (need.kind) {
    case "level":
      return `level:${need.level}`;
    case "stands":
      return `stands:${need.building}`;
    case "tier":
      return `tier:${need.node}`;
    case "store":
      return `store:${need.level}`;
    case "essence":
    case "labor":
      return need.kind;
  }
};

const EFFECT_TONE: Record<NodeState, string> = {
  ready: "text-hud-good",
  done: "text-hud-gold",
  short: "text-hud-muted",
  locked: "text-hud-muted",
};

const isPrice = (need: Need): need is Extract<Need, { kind: "essence" | "labor" }> =>
  need.kind === "essence" || need.kind === "labor";

const needIcon = (need: Need): IconMeaning => {
  switch (need.kind) {
    case "essence":
      return "essence";
    case "labor":
      return "labor";
    case "level":
    case "store":
      return "realm";
    case "stands":
    case "tier":
      return need.icon;
  }
};
