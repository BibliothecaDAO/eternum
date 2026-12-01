import "./victory-burst.css";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { Icon } from "@/ui/design-system/icon";
import { FIGHT_RESULT, SUPPLY_POST, TROOPS } from "@/ui/design-system/kit/words";
import { configManager, isSupplyPost, siteDisplayName } from "@bibliothecadao/eternum";
import { formatShort } from "@bibliothecadao/types";
import { useEffect, type CSSProperties } from "react";
import { create } from "zustand";

import type { SiteClear } from "./site-outcome";

const VICTORY_BURST_MS = 1_500;
const BURST_REACH = { side: 150, above: 150, below: 120 };

interface Burst {
  clear: SiteClear;
  at: { x: number; y: number };
}

const useVictoryBurstStore = create<{ burst: Burst | null }>(() => ({ burst: null }));

export const showVictoryBurst = (clear: SiteClear, at: Burst["at"]): void =>
  useVictoryBurstStore.setState({ burst: { clear, at } });

const endVictoryBurst = (): void => useVictoryBurstStore.setState({ burst: null });

export const useVictoryBurstShown = (): boolean => useVictoryBurstStore((state) => state.burst !== null);

export const VictoryBurst = () => {
  const burst = useVictoryBurstStore((state) => state.burst);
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
  const { x, y } = keptOnScreen(at);
  const placed = { left: x, top: y, "--victory-burst-ms": `${VICTORY_BURST_MS}ms` } as CSSProperties;
  return (
    <div
      role="status"
      aria-label={`${FIGHT_RESULT.victory}: ${siteDisplayName(Number(clear.siteId))} ${FIGHT_RESULT.cleared}`}
      className="victory-burst"
      data-victory-burst
      style={placed}
    >
      <span className="victory-burst__ring" aria-hidden="true" />
      <span className="victory-burst__crest" aria-hidden="true">
        <Icon name="victory" size={64} />
      </span>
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

const keptOnScreen = ({ x, y }: Burst["at"]): Burst["at"] => ({
  x: Math.min(Math.max(x, BURST_REACH.side), window.innerWidth - BURST_REACH.side),
  y: Math.min(Math.max(y, BURST_REACH.above), window.innerHeight - BURST_REACH.below),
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
