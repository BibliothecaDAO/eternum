import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { useGameView } from "@/hooks/use-game-view";
import { gameLayers } from "@/three/game-ui/game-layers";
import { FigureRoll } from "@/three/ui/figure-roll";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { stack, type UiBox } from "@/three/ui/ui-node";
import { sizeWithin } from "@/three/ui/ui-layout";
import { followOpenMapArea, type ScreenArea } from "@/three/utils/labels/hud-clearance";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { configManager, isSupplyPost, siteDisplayName } from "@bibliothecadao/eternum";
import { formatShort } from "@bibliothecadao/types";
import { useEffect, useState } from "react";
import { create } from "zustand";

import type { SiteClear } from "./site-outcome";

const VICTORY_BURST_MS = 1_500;
const ABOVE_THE_FIGHT_PX = 150;

interface Burst {
  clear: SiteClear;
  at: { x: number; y: number };
}

const useVictoryBurstStore = create<{ burst: Burst | "due" | null }>(() => ({ burst: null }));

export const victoryBurstDue = (): void => useVictoryBurstStore.setState({ burst: "due" });

export const showVictoryBurst = (clear: SiteClear, at: Burst["at"]): void =>
  useVictoryBurstStore.setState({ burst: { clear, at } });

const endVictoryBurst = (): void => useVictoryBurstStore.setState({ burst: null });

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

const wantsLessMotion = (): boolean => useWorldAppearanceStore.getState().reducedMotion;

const BurstAtFight = ({ burst: { clear, at } }: { burst: Burst }) => {
  const opensPost = useClearOpenedPost(clear.siteId);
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
      const shown = burstOf(look, { clear, opensPost, pageWidth: page.width, passedMs });
      return stack([open && standingInOpenMap(shown, at, open)], { ...page, untouched: true });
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

interface BurstFacts {
  clear: SiteClear;
  opensPost: boolean;
  pageWidth: number;
  passedMs: () => number;
}

const burstOf = (look: HudLook, { clear, opensPost, pageWidth, passedMs }: BurstFacts): UiBox => {
  const { bigTitle, chip } = kitOf(look);
  const post = opensPost && chip(words.supplyPost.open, { iconUrl: iconUrl("flag"), tint: "gold" });
  const lost =
    clear.troopsLost > 0 &&
    chip(formatShort(-clear.troopsLost, { signed: true }), {
      iconUrl: iconUrl("troops"),
      tint: "bad",
      label: words.troops,
    });
  return {
    ...bigTitle(words.fightResult.victory, {
      bursts: true,
      pageWidth,
      notes: [post, lost].filter((note) => note !== false),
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

const standingInOpenMap = (shown: UiBox, at: Burst["at"], area: ScreenArea): UiBox => {
  const { scale } = gameLayers;
  const [left, top, right, bottom] = [area.left, area.top, area.right, area.bottom].map((edge) => edge / scale);
  const open = { width: right! - left!, height: bottom! - top! };
  const { width, height } = sizeWithin(shown, Infinity);
  const across = keptBetween(at.x / scale - left! - width / 2, 0, open.width - width);
  const down = keptBetween(at.y / scale - top! - ABOVE_THE_FIGHT_PX - height, 0, open.height - height);
  return stack([{ ...shown, offset: [across, down] }], { ...open, offset: [left!, top!], clipped: true });
};

const keptBetween = (value: number, least: number, most: number): number => Math.max(least, Math.min(value, most));

const useClearOpenedPost = (siteId: SiteClear["siteId"]) => {
  const { setup } = useGame();
  const now = useCurrentDefaultTick();
  const site = setup.store.get("ExpeditionSite", {
    game_id: configManager.getActiveGameId(),
    entity_id: BigInt(siteId),
  });
  return Boolean(site?.clear && isSupplyPost(setup.store, site, site.clear.home_id, now));
};
