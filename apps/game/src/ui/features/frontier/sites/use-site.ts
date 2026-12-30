import { playUnitCommandSound } from "@/audio/unit-command-audio";
import { sendOnce } from "@/hooks/store/use-actions-in-flight";
import { getExplorerStaminaSnapshot } from "@/lib/army-stamina/source-resolution";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { armyOaths, getTileAt, isTileOccupierUsableSite, oathWellStamina } from "@bibliothecadao/eternum";
import { contractReasonOf } from "@bibliothecadao/provider";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { resolveExplorerTroops } from "@bibliothecadao/eternum/troop-stamina";
import type { GameplayAccount, SystemCalls, TroopType } from "@bibliothecadao/types";

import { type MapSiteKind, mapSiteKind } from "./map-site-plan";
import { armWellRefill } from "./well-refill";
import { playOnApplied } from "@/audio/sound-cues";

type SiteTile = { col: number; row: number; alt: boolean };

export const usableSiteAt = (store: NativeFactStore, tile: SiteTile): { kind: MapSiteKind; tile: SiteTile } | null => {
  const occupier = getTileAt(store, tile.alt, tile.col, tile.row)?.occupier_type;
  const kind = occupier !== undefined && isTileOccupierUsableSite(occupier) ? mapSiteKind(occupier) : null;
  return kind ? { kind, tile } : null;
};

export const siteUseFacts = (
  store: NativeFactStore,
  site: { kind: MapSiteKind; tile: SiteTile },
  army: NativeRows["ExplorerTroops"] | undefined,
  timestamp: number,
) => {
  const snapshot =
    army && getExplorerStaminaSnapshot({ timestamp, liveTroops: resolveExplorerTroops(store, army, timestamp) });
  return {
    kind: site.kind,
    gain: site.kind === "Well" && army && snapshot ? oathWellStamina(armyOaths(store, army), snapshot.max) : undefined,
    stamina: snapshot ? { current: snapshot.current, max: snapshot.max } : undefined,
  };
};

const siteUseRefusal = (error: unknown): string =>
  contractReasonOf(error) === "tile is not a shrine or well" ? words.siteUse.alreadyUsed : words.siteUse.failed;

export const sendSiteUse = async ({
  systemCalls,
  signer,
  explorerId,
  troop,
  site,
}: {
  systemCalls: Pick<SystemCalls, "interact_site">;
  signer: GameplayAccount;
  explorerId: number;
  troop: TroopType | undefined;
  site: { kind: MapSiteKind; tile: SiteTile };
}): Promise<void> => {
  try {
    await sendOnce("army", explorerId, { order: "empower" }, async () => {
      playUnitCommandSound("move", troop);
      const sent = await systemCalls.interact_site({
        signer,
        explorer_id: explorerId,
        coord: { alt: site.tile.alt, x: site.tile.col, y: site.tile.row },
      });
      if (site.kind === "Well") armWellRefill(explorerId);
      return sent;
    }).then(playOnApplied(site.kind === "Well" ? "site.use.well" : "site.use.shrine"));
  } catch (error) {
    toast.failed(error, siteUseRefusal(error));
  }
};
