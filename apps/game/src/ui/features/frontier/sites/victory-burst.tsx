import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useGameView } from "@/hooks/use-game-view";
import { gameLayers } from "@/three/game-ui/game-layers";
import { FigureRoll } from "@/three/ui/figure-roll";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { stack, type UiBox } from "@/three/ui/ui-node";
import { sizeWithin } from "@/three/ui/ui-layout";
import type { Rect } from "@/three/map-plates/map-plate-layout";
import { followOpenMapArea, PAGE_INSET, type ScreenArea } from "@/three/utils/labels/hud-clearance";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { configManager, isSupplyPost, siteDisplayName } from "@bibliothecadao/eternum";
import { formatGain, resourceName, sharedWords } from "@bibliothecadao/types";
import { useEffect, useState } from "react";
import { create } from "zustand";

import { useFrontierRealm } from "../frontier-home";
import { useVeilBoss } from "../use-veil-boss";
import type { SiteClear } from "./site-outcome";

const VICTORY_BURST_MS = 1_500;
const REWARD_ABOVE_FIGHT_PX = 45;
const WORD_ABOVE_REWARD_PX = 60;

interface Burst {
  clear: SiteClear;
  at: { x: number; y: number };
  armies: readonly Rect[];
}

const useVictoryBurstStore = create<{ burst: Burst | "due" | null }>(() => ({ burst: null }));

export const victoryBurstDue = (): void => useVictoryBurstStore.setState({ burst: "due" });

export const showVictoryBurst = (clear: SiteClear, at: Burst["at"], armies: Burst["armies"]): void =>
  useVictoryBurstStore.setState({ burst: { clear, at, armies } });

const endVictoryBurst = (): void => useVictoryBurstStore.setState({ burst: null });

export const isVictoryBurstPlaying = (): boolean => useVictoryBurstStore.getState().burst !== null;

export const useVictoryBurstPlaying = (): boolean => useVictoryBurstStore((state) => state.burst !== null);

export const VictoryBurst = () => {
  const burst = useVictoryBurstStore((state) => (state.burst === "due" ? null : state.burst));
  useEffect(() => {
    if (!burst) return;
    const ends = setTimeout(endVictoryBurst, VICTORY_BURST_MS);
    window.addEventListener("pointerdown", endVictoryBurst, { once: true, capture: true });
    return () => {
      clearTimeout(ends);
      window.removeEventListener("pointerdown", endVictoryBurst, { capture: true });
    };
  }, [burst]);
  return burst ? <BurstAtFight key={`${burst.clear.siteId}`} burst={burst} /> : null;
};

const BURST = "victory-burst";

const BurstAtFight = ({ burst }: { burst: Burst }) => {
  const { clear } = burst;
  const opensPost = useClearOpenedPost(clear.siteId);
  const won = useWon(clear);
  const open = useOpenMapArea();
  const [startedAt] = useState(() => performance.now());
  const [roll] = useState(() => new FigureRoll(wantsLessMotion));
  useEffect(() => {
    roll.play(BURST, startedAt, VICTORY_BURST_MS);
  }, [roll, startedAt]);
  useGameView(
    "labels",
    "frontier",
    (look, page) => {
      const passedMs = () => performance.now() - startedAt;
      const facts = { clear, won, opensPost, pageWidth: page.width, passedMs };
      return stack([open && standingInOpenMap(look, facts, burst, open)], {
        ...page,
        untouched: true,
      });
    },
    roll,
  );
  return null;
};

const useOpenMapArea = (): ScreenArea | null => {
  const [open, setOpen] = useState<ScreenArea | null>(null);
  useEffect(() => {
    return followOpenMapArea(setOpen);
  }, []);
  return open;
};

interface Won {
  amount: number;
  of: string;
}

interface BurstFacts {
  clear: SiteClear;
  won: Won | null;
  opensPost: boolean;
  pageWidth: number;
  passedMs: () => number;
}

const burstOf = (
  look: HudLook,
  { clear, won, opensPost, pageWidth, passedMs }: BurstFacts,
  gap: number,
  wordless = false,
): UiBox => {
  const { bigTitle, chip, floating } = kitOf(look);
  const post = opensPost && chip(words.supplyPost.open, { iconUrl: iconUrl("flag"), tint: "gold" });
  const reward = won !== null && floating(formatGain(won.amount), "gold", { of: won.of });
  return {
    ...bigTitle(words.fightResult.victory, {
      bursts: true,
      pageWidth,
      wordless,
      notes: [reward, post].filter((note) => note !== false),
      gap,
      lastsMs: VICTORY_BURST_MS,
      passedMs,
      isStill: wantsLessMotion,
    }),
    element: {
      tag: "div",
      label: `${words.fightResult.victory}: ${siteDisplayName(Number(clear.siteId))} ${words.fightResult.cleared}`,
      attributes: { role: "status", "data-victory-burst": "" },
    },
  };
};

const standingInOpenMap = (look: HudLook, facts: BurstFacts, burst: Burst, area: ScreenArea): UiBox => {
  const { scale } = gameLayers;
  const { at } = burst;
  const [left, top, right, bottom] = [area.left, area.top, area.right, area.bottom].map((edge) => edge / scale);
  const open = { width: right! - left!, height: bottom! - top! };
  const armies = burst.armies.map(({ x, y, width, height }) => ({
    x: x / scale - left!,
    y: y / scale - top!,
    width: width / scale,
    height: height / scale,
  }));
  const isTold = facts.won !== null || facts.opensPost;
  const told = isTold && sizeWithin(burstOf(look, facts, 0, true), Infinity);
  const withRewardClear = (block: Rect): Rect => {
    if (!told) return block;
    const reward = {
      ...told,
      x: block.x + (block.width - told.width) / 2,
      y: block.y + block.height - told.height,
    };
    return { ...block, y: block.y + leastMoveOff(reward, armies, open.height) };
  };
  const inset = PAGE_INSET / scale;
  const placeOf = (shown: UiBox, stands: "above the fallen" | "on the fallen" = "above the fallen"): Rect => {
    const { width, height } = sizeWithin(shown, Infinity);
    const over = stands === "on the fallen" ? height / 2 : REWARD_ABOVE_FIGHT_PX + height;
    const x = keptBetween(at.x / scale - left! - width / 2, inset, open.width - width - inset);
    const y = keptBetween(at.y / scale - top! - over, 0, open.height - height);
    return { x, y, width, height };
  };
  const usual = withRewardClear(placeOf(burstOf(look, facts, WORD_ABOVE_REWARD_PX)));
  const word = {
    ...usual,
    height: sizeWithin(burstOf(look, { ...facts, won: null, opensPost: false }, 0), Infinity).height,
  };
  const raise = moveOff(word, armies, "up");
  const hasRoom = raise <= usual.y;
  const shown = burstOf(look, facts, WORD_ABOVE_REWARD_PX + raise, !hasRoom && isTold);
  const { x, y } = hasRoom
    ? { x: usual.x, y: usual.y - raise }
    : withRewardClear(placeOf(shown, isTold ? "above the fallen" : "on the fallen"));
  return stack([{ ...shown, offset: [x, y] }], { ...open, offset: [left!, top!], clipped: true });
};

const moveOff = (shown: Rect, armies: readonly Rect[], way: "up" | "down"): number =>
  armies
    .filter((army) => army.x < shown.x + shown.width && shown.x < army.x + army.width)
    .toSorted((one, other) => (way === "up" ? other.y - one.y : one.y - other.y))
    .reduce((move, army) => {
      const top = way === "up" ? shown.y - move : shown.y + move;
      const isCrossed = top < army.y + army.height && army.y < top + shown.height;
      if (!isCrossed) return move;
      return way === "up" ? shown.y + shown.height - army.y : army.y + army.height - shown.y;
    }, 0);

const leastMoveOff = (shown: Rect, armies: readonly Rect[], openHeight: number): number => {
  const moves = [moveOff(shown, armies, "down"), -moveOff(shown, armies, "up")];
  const inSight = moves.filter((move) => shown.y + move >= 0 && shown.y + move + shown.height <= openHeight);
  return inSight.toSorted((one, other) => Math.abs(one) - Math.abs(other))[0] ?? 0;
};

const keptBetween = (value: number, least: number, most: number): number => Math.max(least, Math.min(value, most));

const useWon = ({ siteId, reward }: SiteClear): Won | null => {
  const boss = useVeilBoss(useFrontierRealm());
  if (reward) return { amount: reward.amount, of: resourceName(reward.resourceId, false, reward.amount) };
  return boss?.siteId === BigInt(siteId) ? { amount: boss.now.fragments, of: sharedWords.fragments.other } : null;
};

const useClearOpenedPost = (siteId: SiteClear["siteId"]) => {
  const { setup } = useGame();
  const now = useCurrentDefaultTick();
  const site = setup.store.get("ExpeditionSite", {
    game_id: configManager.getActiveGameId(),
    entity_id: BigInt(siteId),
  });
  return Boolean(site?.clear && isSupplyPost(setup.store, site, site.clear.home_id, now));
};
