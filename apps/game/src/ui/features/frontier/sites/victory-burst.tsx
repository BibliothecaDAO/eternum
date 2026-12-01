import "./victory-burst.css";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { followOpenMapArea, type ScreenArea } from "@/three/utils/labels/hud-clearance";
import { Icon } from "@/ui/design-system/icon";
import { FIGHT_RESULT, SUPPLY_POST, TROOPS } from "@/ui/design-system/kit/words";
import { configManager, isSupplyPost, siteDisplayName } from "@bibliothecadao/eternum";
import { formatShort } from "@bibliothecadao/types";
import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";

import { useHudPixels } from "../hud/hud-popover";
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

const BurstAtFight = ({ burst: { clear, at } }: { burst: Burst }) => {
  const opensPost = useClearOpenedPost(clear.siteId);
  const block = useRef<HTMLDivElement>(null);
  const place = usePlaceOverFight(block, at);
  return (
    <div className="victory-burst-area" style={place ? { visibility: "visible", ...place.area } : undefined}>
      <div
        ref={block}
        role="status"
        aria-label={`${FIGHT_RESULT.victory}: ${siteDisplayName(Number(clear.siteId))} ${FIGHT_RESULT.cleared}`}
        className="victory-burst"
        data-victory-burst
        style={{ ...place?.block, "--victory-burst-ms": `${VICTORY_BURST_MS}ms` } as CSSProperties}
      >
        <span className="victory-burst__ring" aria-hidden="true" />
        <b className="victory-burst__word">{FIGHT_RESULT.victory}</b>
        {opensPost && (
          <span className="victory-burst__figure" data-tone="gold">
            <Icon name="flag" size={18} />
            {SUPPLY_POST.open}
          </span>
        )}
        {clear.troopsLost > 0 && (
          <span className="victory-burst__figure" data-tone="bad" aria-label={TROOPS}>
            <Icon name="troops" size={18} />
            {formatShort(-clear.troopsLost, { signed: true })}
          </span>
        )}
      </div>
    </div>
  );
};

interface Place {
  area: { left: number; top: number; width: number; height: number };
  block: { left: number; top: number };
}

const usePlaceOverFight = (block: RefObject<HTMLElement>, at: Burst["at"]): Place | null => {
  const toHud = useHudPixels();
  const [place, setPlace] = useState<Place | null>(null);
  useLayoutEffect(
    () =>
      followOpenMapArea((area) => {
        const { offsetWidth: width, offsetHeight: height } = block.current!;
        const open = {
          left: toHud(area.left),
          right: toHud(area.right),
          top: toHud(area.top),
          bottom: toHud(area.bottom),
        };
        setPlace(placeInOpenMap({ x: toHud(at.x), y: toHud(at.y) }, { width, height }, open));
      }),
    [block, at, toHud],
  );
  return place;
};

const placeInOpenMap = (fight: Burst["at"], block: { width: number; height: number }, open: ScreenArea): Place => {
  const area = { left: open.left, top: open.top, width: open.right - open.left, height: open.bottom - open.top };
  return {
    area,
    block: {
      left: keptBetween(fight.x - open.left - block.width / 2, 0, area.width - block.width),
      top: keptBetween(fight.y - open.top - ABOVE_THE_FIGHT_PX - block.height, 0, area.height - block.height),
    },
  };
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
