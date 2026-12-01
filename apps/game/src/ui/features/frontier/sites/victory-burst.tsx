import "./victory-burst.css";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { Icon } from "@/ui/design-system/icon";
import { FIGHT_RESULT, SUPPLY_POST, TROOPS } from "@/ui/design-system/kit/words";
import { configManager, isSupplyPost, siteDisplayName } from "@bibliothecadao/eternum";
import { formatShort } from "@bibliothecadao/types";
import { useContext, useEffect, type CSSProperties } from "react";
import { create } from "zustand";

import { HudPopoverRoot } from "../hud/hud-popover";
import type { SiteClear } from "./site-outcome";

const VICTORY_BURST_MS = 1_500;
const ABOVE_THE_FIGHT_PX = 150;
const BURST_REACH = { side: 150, above: ABOVE_THE_FIGHT_PX + 140, below: 16 };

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
  const { scale } = useContext(HudPopoverRoot);
  const { x, y } = keptOnScreen(at, scale);
  const placed = {
    left: x,
    top: y,
    "--victory-burst-ms": `${VICTORY_BURST_MS}ms`,
    "--victory-burst-lift": `${ABOVE_THE_FIGHT_PX}px`,
  } as CSSProperties;
  return (
    <div
      role="status"
      aria-label={`${FIGHT_RESULT.victory}: ${siteDisplayName(Number(clear.siteId))} ${FIGHT_RESULT.cleared}`}
      className="victory-burst"
      data-victory-burst
      style={placed}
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
  );
};

const keptOnScreen = ({ x, y }: Burst["at"], hudScale: number): Burst["at"] => ({
  x: Math.min(Math.max(x / hudScale, BURST_REACH.side), window.innerWidth / hudScale - BURST_REACH.side),
  y: Math.min(Math.max(y / hudScale, BURST_REACH.above), window.innerHeight / hudScale - BURST_REACH.below),
});

const useClearOpenedPost = (siteId: SiteClear["siteId"]) => {
  const { setup } = useGame();
  const now = useCurrentDefaultTick();
  const site = setup.store.get("ExpeditionSite", {
    game_id: configManager.getActiveGameId(),
    entity_id: BigInt(siteId),
  });
  return Boolean(site?.clear && isSupplyPost(setup.store, site, site.clear.home_id, now));
};
