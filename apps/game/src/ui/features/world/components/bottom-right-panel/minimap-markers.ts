import {
  configManager,
  expeditionSpires,
  mapDay,
  getExplorerOwner,
  readDefaultTick,
  readExpeditionRules,
  REALM_SKIN_MODELS,
} from "@bibliothecadao/eternum";
import {
  isAspectAlly,
  deepGateTiles,
  readDeepMap,
  viewerAspects,
  deepSiteHolder,
  type DeepSiteView,
  type NativeFactStore,
} from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION, StructureType } from "@bibliothecadao/types";
import type { FactView } from "@/sync/fact-views";
import { sideOf, watchedSide } from "@/utils/entity-ownership";
import {
  deepSiteMeaning,
  mineMeaning,
  readStructureMeaning,
  realmMarkerMeaning,
} from "@/ui/design-system/domain-icon-meaning";
import { realmSkinPainting } from "@/ui/design-system/home-icons";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { MarkerOwner } from "@/ui/design-system/marker-owner";

const minimapSign = (name: IconMeaning): IconMeaning => (name === "hyperstructure" ? "hyperstructure-sign" : name);

export interface MinimapMarker {
  name: IconMeaning;
  owner: MarkerOwner;
  value?: string;
  undefended?: boolean;
}
export const placeMarkerKey = (col: number, row: number) => `place:${col}:${row}`;
const lastDeepMarkers = new WeakMap<NativeFactStore, Map<string, MinimapMarker>>();
export const minimapMarkersView: FactView<Map<string, MinimapMarker>> = {
  models: [
    "Structure",
    ...REALM_SKIN_MODELS,
    "ExplorerTroops",
    "PlayerEntry",
    "GameRegistry",
    "ExpeditionSite",
    "ExpeditionSpire",
    "RealmResearch",
    "SliceRules",
    "SettlementRules",
    "HomeAspect",
    "DeepSite",
    "DeepDay",
    "DeepRules",
    "DeepRing",
    "DeepTick",
    "Guard",
    "GarrisonSlot",
    "TileOccupancy",
  ],
  clock: (store) => deepClock(store),
  read: (store, viewer) => {
    const game = configManager.getActiveGameId();
    const account = viewer === null ? null : BigInt(viewer);
    // Whose a mark is by the map labels' own rules: a watching viewer's seat colours, else the viewer's side.
    const ownership = (owner: bigint, isAlly: boolean): MarkerOwner => {
      const watched = watchedSide(owner);
      if (watched) return watched.seat === null ? "nobody" : `seat-${watched.seat}`;
      return sideOf({
        isMine: account !== null && owner === account,
        isAlly,
        owner: { address: owner },
      });
    };
    const aspects = viewerAspects(store, game, account);
    const markers = new Map<string, MinimapMarker>();
    for (const row of store.inGame("Structure", game)) {
      const category = row.base.category;
      if (category === StructureType.DeepSite) continue;
      const name =
        category === StructureType.Realm
          ? realmMarkerMeaning(row.base.level, false, realmSkinPainting(store, row))
          : category === StructureType.Village
            ? "map-village"
            : category === StructureType.Mine
              ? mineMeaning(row.metadata.mine_kind)
              : readStructureMeaning(store, row);
      markers.set(String(row.entity_id), {
        name: minimapSign(name),
        owner: ownership(row.owner, false),
        value: category === StructureType.Realm ? String(row.base.level) : undefined,
      });
    }
    const now = readDefaultTick();
    for (const { col, row, realm } of now === undefined ? [] : expeditionSpires(store, game, now)) {
      if (ownership(realm.owner, false) === "own")
        markers.set(placeMarkerKey(col, row), { name: "spire", owner: "own" });
    }
    const map = readDeepMap(store, readDefaultTick(), game);
    if (map.status !== "syncing") {
      const visible = new Map<string, MinimapMarker>();
      if ("sites" in map) {
        for (const site of map.sites)
          visible.set(String(site.id), deepSiteMarker(site, deepSiteHolder(store, site), aspects, ownership));
      }
      if (map.status === "settling" || map.status === "ready") {
        const rules = store.require("DeepRules", { game_id: game });
        const { spacing } = store.require("SettlementRules", { game_id: game });
        for (const gate of deepGateTiles(rules, map.day, spacing))
          visible.set(placeMarkerKey(gate.col, gate.row), {
            name: "portal",
            owner: aspects.has(gate.aspect) ? "own" : "nobody",
          });
      }
      lastDeepMarkers.set(store, visible);
    }
    for (const [id, marker] of lastDeepMarkers.get(store) ?? []) markers.set(id, marker);
    for (const row of store.inGame("ExplorerTroops", game)) {
      const count = Number(row.troops.count) / RESOURCE_PRECISION;
      const owner = getExplorerOwner(store, row);
      const mine = account !== null && owner === account;
      markers.set(String(row.explorer_id), {
        name: "map-army",
        owner: ownership(owner, !mine && isAspectAlly(store, game, account, row.owner)),
        value: count < 1000 ? "•" : count <= 5000 ? "••" : "•••",
      });
    }
    return markers;
  },
};

const deepSiteMarker = (
  site: DeepSiteView,
  holder: bigint,
  aspects: ReadonlySet<number>,
  ownership: (owner: bigint, isAlly: boolean) => MarkerOwner,
): MinimapMarker => {
  const held = holder !== 0n;
  return {
    name: minimapSign(deepSiteMeaning(site.kind)),
    owner: held ? ownership(holder, aspects.has(site.aspect)) : "nobody",
    undefended: held && site.garrisons.length === 0,
  };
};

const deepClock = (store: NativeFactStore): string | undefined => {
  const now = readDefaultTick();
  if (now === undefined) return undefined;
  const game = configManager.getActiveGameId();
  const calendar = readExpeditionRules(store, game);
  const day = calendar ? mapDay(calendar, now)?.index : undefined;
  const rules = store.get("SliceRules", { game_id: game });
  const interval = rules ? Number(rules.tick_config.armies_tick_in_seconds) : 0;
  const tick = interval > 0 ? Math.floor(now / interval) : undefined;
  return day === undefined && tick === undefined ? undefined : `${day ?? ""}:${tick ?? ""}`;
};
