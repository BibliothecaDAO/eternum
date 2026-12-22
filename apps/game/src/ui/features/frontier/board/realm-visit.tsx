import { useGame } from "@/hooks/context/game-context";
import { useGoToStructure } from "@/hooks/helpers/use-navigate";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { type RealmVisit, useRealmVisit, type VisitPlace } from "@/sync/active-game-client";
import { configManager, Position, structureMapPosition } from "@bibliothecadao/eternum";
import { safeInteger, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useCallback, useEffect, useRef } from "react";
import { useLatest } from "@/hooks/use-latest";

/** The visited realm's row, once the visit's scope has brought it into the store. */
export const useVisitedRealm = (visit: RealmVisit | null): NativeRows["Structure"] | null => {
  const structureId = visit?.structureId ?? null;
  const select = useCallback(
    (store: NativeFactStore) =>
      structureId === null
        ? null
        : (store.get("Structure", { game_id: configManager.getActiveGameId(), entity_id: structureId }) ?? null),
    [structureId],
  );
  return useNativeSelection(VISITED_MODELS, select);
};

const VISITED_MODELS = ["Structure"] as const;

/**
 * A visit's way in and out, held once above the HUD's layouts (FrontierHud), so a desktop<->phone change, which remounts
 * the foot, replays nothing. A visit that opens on arrival (see RealmVisit) opens the realm where it says (its board, or
 * the world map on it, or a place of it there) once its rows arrive with the visit's scope, as a realm the player does
 * not own, so every order stays off; it opens once per visit asked for. A spectator's visit that ends returns to the
 * player's own realm.
 */
export const useRealmVisitNavigation = (home: NativeRows["Structure"] | null) => {
  const { setup } = useGame();
  const visit = useRealmVisit();
  const previousVisit = useRef(visit);
  const openedVisit = useRef<RealmVisit | null>(null);
  const visited = useVisitedRealm(visit);
  const goToStructure = useGoToStructure(setup);
  /** A realm's board, the world map on it, or a place of it on the map (its army, or itself, where shared). */
  const openRealm = (
    realm: NativeRows["Structure"],
    spectator: boolean,
    on: "realm" | "map" | VisitPlace = "realm",
  ) => {
    if (typeof on === "object") {
      const { col, row, alt } = on.tile;
      useUIStore.getState().setMapLayer(alt);
      void goToStructure(safeInteger(realm.entity_id), Position.fromContract({ x: col, y: row }), true, { spectator });
      if (on.select.kind === "army") useUIStore.getState().selectOnMap(on.select);
      return;
    }
    const site = structureMapPosition(setup.store, realm);
    if (site)
      void goToStructure(safeInteger(realm.entity_id), Position.fromContract(site), on === "map", { spectator });
  };
  const opener = useLatest(openRealm);

  useEffect(() => {
    // Once per visit asked for, as soon as its realm is in the store: a Visit of the realm already watched opens it
    // too, and a later fact about the realm opens nothing again.
    if (!visit?.opensOn || !visited || openedVisit.current === visit) return;
    openedVisit.current = visit;
    opener.current(visited, true, visit.opensOn);
  }, [visit, visited, opener]);

  useEffect(() => {
    if (visit) {
      previousVisit.current = visit;
      return;
    }
    if (!previousVisit.current) return;
    if (!useUIStore.getState().isSpectating) {
      previousVisit.current = null;
      return;
    }
    if (home) {
      previousVisit.current = null;
      opener.current(home, false);
    }
  }, [visit, home, opener]);
};
