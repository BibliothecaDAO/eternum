import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useGameView } from "@/hooks/use-game-view";
import { gameLayers } from "@/three/game-ui/game-layers";
import { useFightHoldStore } from "@/three/combat/fight-hold";
import { FigureRoll } from "@/three/ui/figure-roll";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { stack, type UiBox } from "@/three/ui/ui-node";
import { sizeWithin } from "@/three/ui/ui-layout";
import type { Rect, Size } from "@/three/map-plates/map-plate-layout";
import { followOpenMapArea, PAGE_INSET, type ScreenArea } from "@/three/utils/labels/hud-clearance";
import { words } from "@/ui/design-system/kit/words";
import { configManager, isSupplyPost, siteIdentity } from "@bibliothecadao/eternum";
import { formatGain, resourceName, sharedWords, StructureType } from "@bibliothecadao/types";
import { useEffect, useState } from "react";
import { create } from "zustand";

import { useFrontierRealm } from "../frontier-home";
import { useVeilBoss } from "../use-veil-boss";
import { PetNotice } from "./pet-notice";
import type { SiteClear } from "./site-outcome";

const VICTORY_BURST_MS = 1_500;
const REWARD_ABOVE_FIGHT_PX = 45;
const WORD_ABOVE_REWARD_PX = 24;
const REWARD_CLEAR_PX = 16;
const UNTOLD = { won: null, opensPost: false } as const;

interface Burst {
  clear: SiteClear;
  at: { x: number; y: number };
  units: readonly Rect[];
  isFirst: boolean;
}

const useVictoryBurstStore = create<{
  due: readonly SiteClear["siteId"][];
  bursts: readonly Burst[];
  pet?: SiteClear["freedPet"];
}>(() => ({
  due: [],
  bursts: [],
}));

useVictoryBurstStore.subscribe(({ bursts }) =>
  useFightHoldStore.setState({ isVictoryTold: bursts.some(({ isFirst }) => isFirst) }),
);

export const victoryBurstDue = ({ siteId }: SiteClear): void =>
  useVictoryBurstStore.setState(({ due }) => ({ due: [...due, siteId] }));

export const showVictoryBurst = (clear: SiteClear, at: Burst["at"], units: Burst["units"], isFirst = true): void =>
  useVictoryBurstStore.setState(({ due, bursts }) => ({
    due: due.filter((siteId) => siteId !== clear.siteId),
    bursts: [...bursts.filter((burst) => burst.clear.siteId !== clear.siteId), { clear, at, units, isFirst }],
  }));

const endVictoryBurst = (ended: Burst): void =>
  useVictoryBurstStore.setState(({ bursts }) => ({
    bursts: bursts.filter((burst) => burst !== ended),
    ...(ended.clear.freedPet ? { pet: ended.clear.freedPet } : {}),
  }));

type Bursts = ReturnType<typeof useVictoryBurstStore.getState>;
const isBurstTold = ({ due, bursts }: Bursts): boolean => due.length > 0 || bursts.length > 0;

export const isVictoryBurstPlaying = (): boolean => isBurstTold(useVictoryBurstStore.getState());

export const useVictoryBurstPlaying = (): boolean => useVictoryBurstStore(isBurstTold);

export const VictoryBurst = () => {
  const bursts = useVictoryBurstStore((state) => state.bursts);
  const pet = useVictoryBurstStore((state) => state.pet);
  return (
    <>
      {bursts.map((burst) => (
        <BurstAtFight key={`${burst.clear.siteId}`} burst={burst} />
      ))}
      {pet && (
        <PetNotice key={String(pet.id)} pet={pet} dismiss={() => useVictoryBurstStore.setState({ pet: undefined })} />
      )}
    </>
  );
};

const BURST = "victory-burst";

const BurstAtFight = ({ burst }: { burst: Burst }) => {
  const { clear } = burst;
  const { setup } = useGame();
  const { name } = siteIdentity(Number(clear.siteId), setup.store, StructureType[clear.kind]);
  const opensPost = useClearOpenedPost(clear.siteId);
  const won = useWon(clear);
  const open = useOpenMapArea();
  const [startedAt] = useState(() => performance.now());
  const [roll] = useState(() => new FigureRoll(wantsLessMotion));
  useEffect(() => {
    roll.play(BURST, startedAt, VICTORY_BURST_MS);
    const end = () => endVictoryBurst(burst);
    const ends = setTimeout(end, VICTORY_BURST_MS);
    if (burst.isFirst) window.addEventListener("pointerdown", end, { once: true, capture: true });
    return () => {
      clearTimeout(ends);
      window.removeEventListener("pointerdown", end, { capture: true });
    };
  }, [burst, roll, startedAt]);
  useGameView(
    "labels",
    "frontier",
    (look, page) => {
      const passedMs = () => performance.now() - startedAt;
      const facts = { name, won, opensPost, pageWidth: page.width, passedMs };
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
  name: string;
  won: Won | null;
  opensPost: boolean;
  pageWidth: number;
  passedMs: () => number;
}

const burstOf = (look: HudLook, { name, won, opensPost, pageWidth, passedMs }: BurstFacts, wordless = false): UiBox => {
  const { bigTitle, chip, floating } = kitOf(look);
  const post = opensPost && chip(words.supplyPost.open, { iconUrl: courtIcon("flag"), tint: "gold" });
  const reward = won !== null && floating(formatGain(won.amount), "gold", { of: won.of });
  return {
    ...bigTitle(words.fightResult.victory, {
      bursts: true,
      pageWidth,
      wordless,
      notes: [reward, post].filter((note) => note !== false),
      gap: 0,
      lastsMs: VICTORY_BURST_MS,
      passedMs,
      isStill: wantsLessMotion,
    }),
    element: {
      tag: "div",
      label: `${words.fightResult.victory}: ${words.siteCleared.cleared(name)}`,
      attributes: { role: "status", "data-victory-burst": "" },
    },
  };
};

const standingInOpenMap = (
  look: HudLook,
  facts: BurstFacts,
  { at, units, isFirst }: Burst,
  area: ScreenArea,
): UiBox => {
  const { scale } = gameLayers;
  const [left, top, right, bottom] = [area.left, area.top, area.right, area.bottom].map((edge) => edge / scale);
  const open = { width: right! - left!, height: bottom! - top! };
  const inset = PAGE_INSET / scale;
  const isTold = facts.won !== null || facts.opensPost;
  const reward = burstOf(look, facts, true);
  const word = burstOf(look, { ...facts, ...UNTOLD });
  const { width, height } = sizeWithin(isTold ? reward : word, Infinity);
  const over = isTold ? REWARD_ABOVE_FIGHT_PX + height : height / 2;
  const room = { top: top!, bottom: bottom! };
  const standing = units.map((unit) => onPage(unit, scale));
  const overFallen = {
    x: left! + keptBetween(at.x / scale - left! - width / 2, inset, open.width - width - inset),
    y: top! + keptBetween(at.y / scale - top! - over, 0, open.height - height) - REWARD_CLEAR_PX,
    width,
    height: height + REWARD_CLEAR_PX,
  };
  const rewardAt = { ...overFallen, y: freeHeight(overFallen, standing, room) + REWARD_CLEAR_PX, height };
  const fallen = { x: rewardAt.x - left!, y: rewardAt.y - top! };
  const taken = isTold ? [...standing, rewardAt] : standing;
  const wanted = wordInTheMiddle(sizeWithin(word, Infinity), facts.pageWidth / 2, rewardAt.y);
  return stack(
    [
      isTold && { ...reward, offset: [fallen.x, fallen.y] },
      isFirst && {
        ...word,
        element: isTold ? WORD_BESIDE_REWARD : word.element,
        offset: [wanted.x - left!, freeHeight(wanted, taken, room) - top!],
      },
      !isFirst && !isTold && { ...word, offset: [fallen.x, fallen.y] },
    ],
    { ...open, offset: [left!, top!], clipped: true },
  );
};

const WORD_BESIDE_REWARD = {
  tag: "div",
  attributes: { "aria-hidden": "true", "data-victory-word": "" },
} as const;

const wordInTheMiddle = ({ width, height }: Size, middle: number, rewardTop: number): Rect => ({
  x: middle - width / 2,
  y: rewardTop - WORD_ABOVE_REWARD_PX - height,
  width,
  height,
});

const onPage = ({ x, y, width, height }: Rect, scale: number): Rect => ({
  x: x / scale,
  y: y / scale,
  width: width / scale,
  height: height / scale,
});

const freeHeight = (word: Rect, taken: readonly Rect[], { top, bottom }: { top: number; bottom: number }): number => {
  const inItsWay = taken.filter((other) => other.x < word.x + word.width && word.x < other.x + other.width);
  const isFree = (y: number) =>
    y >= top &&
    y + word.height <= bottom &&
    inItsWay.every((other) => y + word.height <= other.y || other.y + other.height <= y);
  const besideOthers = inItsWay.flatMap((other) => [other.y - word.height, other.y + other.height]);
  const nearestFirst = [word.y, top, ...besideOthers].toSorted(
    (one, next) => Math.abs(one - word.y) - Math.abs(next - word.y),
  );
  return nearestFirst.find(isFree) ?? keptBetween(word.y, top, bottom - word.height);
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
