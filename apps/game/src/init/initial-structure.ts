import { getGameModeId } from "@/config/game-modes";
import { StructureType } from "@bibliothecadao/types";
import { useUIStore, type AppStore } from "@/hooks/store/use-ui-store";
import { isExplicitSpectateSession } from "@/utils/spectator-session";
import { accountAddress, useAccountStore } from "@/hooks/store/use-account-store";
import { safeInteger, type GameClientSetup as SetupResult } from "@bibliothecadao/eternum/game-client";
import { Position, configManager, structureEntryPosition } from "@bibliothecadao/eternum";

import {
  isEntryDestinationSettled,
  resetEntryDestination,
  settleEntryDestination,
} from "@/game-entry/entry-destination";
import { markGameEntryMilestone } from "@/ui/layouts/game-entry-timeline";

import { followRealmsPlayer, readRealmsPlayer } from "@/shell/herald";

import { resolveInitialStructureSelection } from "../sync/initial-structure-selection";
import { playerScopeApplied } from "../sync/fact-views";

interface InitialSelectableStructure {
  entity_id: number;
  coord_x: number;
  coord_y: number;
  category: number;
}

const readInitialSelectableStructures = (setup: SetupResult, owner?: bigint): InitialSelectableStructure[] => {
  const gameId = configManager.getActiveGameId();
  const realmsOnly = getGameModeId() === "frontier";
  const structures =
    owner === undefined ? setup.store.inGame("Structure", gameId) : setup.store.structuresOwnedBy(gameId, owner);
  return [...structures]
    .flatMap((structure) => {
      if (realmsOnly && structure.base.category !== StructureType.Realm) return [];
      const position = structureEntryPosition(setup.store, structure);
      if (!position) return [];
      return [
        {
          entity_id: safeInteger(structure.entity_id),
          coord_x: position.x,
          coord_y: position.y,
          category: structure.base.category,
        },
      ];
    })
    .sort((left, right) => left.entity_id - right.entity_id);
};

/**
 * Keeps the UI on a structure for the life of the game session. The snapshot can land after boot and the account can
 * be restored after that, so a choice made once at boot left a reload with nothing selected. This chooses again when
 * the facts, the account or the signed-in player change: the player's realm once they own one, else a spectator's
 * realm: the signed-in player's own when they have one here (a player watching a game they played), else the first.
 */
export const followInitialStructure = (setup: SetupResult): (() => void) => {
  resetEntryDestination();
  // The realm this session chose for a spectator, which a realm of their own replaces; one they chose stays.
  let spectatorPick: number | null = null;
  const choose = () => {
    spectatorPick = chooseInitialStructure(setup, useUIStore.getState(), spectatorPick);
  };
  choose();
  const stopFacts = setup.store.subscribe(choose);
  const stopAccount = useAccountStore.subscribe((state, previous) => {
    if (state.account !== previous.account) choose();
  });
  const stopPlayer = followRealmsPlayer(choose);
  return () => {
    stopFacts();
    stopAccount();
    stopPlayer();
  };
};

/** Chooses the session's structure, and answers the realm it picked for a spectator (else the one it had). */
const chooseInitialStructure = (setup: SetupResult, state: AppStore, spectatorPick: number | null): number | null => {
  const viewer = accountAddress();
  const hasSelection = Boolean(state.structureEntityId);
  const picked = state.structureEntityId === spectatorPick || spectatesOwnRealm(setup, state, viewer);
  if (hasSelection && !picked) {
    completeSelection(setup, state);
    return spectatorPick;
  }

  const ownedStructures = viewer === null ? [] : readInitialSelectableStructures(setup, viewer);
  // A session entered to spectate has no viewer, yet opens on the signed-in player's own realm when they have one.
  const player = isExplicitSpectateSession() ? readRealmsPlayer() : null;
  const theirs = player === null ? [] : readInitialSelectableStructures(setup, BigInt(player));
  // A spectator's pick yields only to a realm of the player's own.
  if (hasSelection && ownedStructures.length === 0 && theirs.length === 0) {
    completeSelection(setup, state);
    return spectatorPick;
  }

  const globalStructures =
    ownedStructures.length > 0 ? [] : theirs.length > 0 ? theirs : readInitialSelectableStructures(setup);
  const { selectedStructure, spectator } = resolveInitialStructureSelection({ ownedStructures, globalStructures });
  if (!selectedStructure) {
    if (subjectScopeApplied(setup, viewer)) settleEntryDestination(null);
    return spectatorPick;
  }
  const next = spectator ? selectedStructure.entity_id : null;
  const worldMapPosition = Position.fromContract({ x: selectedStructure.coord_x, y: selectedStructure.coord_y });
  // The realm already shown can still need this choice's role (a spectator fallback that is the player's own realm)
  // or its map position; otherwise nothing changes.
  const unchanged =
    selectedStructure.entity_id === state.structureEntityId &&
    state.isSpectating === spectator &&
    state.worldMapReturnPosition != null;
  if (!unchanged) {
    state.setStructureEntityId(selectedStructure.entity_id, { spectator, worldMapPosition });
    markGameEntryMilestone("initial-structure-selected");
  }
  settleEntryDestination(worldMapPosition);
  return next;
};

/**
 * A realm selected before this choice (one the viewer chose, or a fixture's) stays selected; the entry still takes its
 * map position from it once its facts are here, so the map-first hand-off can open it. Nothing is read once both are
 * known.
 */
const completeSelection = (setup: SetupResult, state: AppStore): void => {
  if (state.worldMapReturnPosition != null && isEntryDestinationSettled()) return;
  const structure = setup.store.get("Structure", {
    game_id: configManager.getActiveGameId(),
    entity_id: state.structureEntityId,
  });
  const position = structure ? structureEntryPosition(setup.store, structure) : null;
  if (!position) return;
  const worldMapPosition = Position.fromContract({ x: position.x, y: position.y });
  if (state.worldMapReturnPosition == null) {
    state.setStructureEntityId(state.structureEntityId, { spectator: state.isSpectating, worldMapPosition });
  }
  settleEntryDestination(worldMapPosition);
};

/**
 * Herald's scope for the entry's subject has applied, so a realm it has not brought is not coming: the player's own
 * scope once their account is connected; a Frontier spectator's only through the leader's visit (spectator-watch,
 * which answers for a season with no leader); elsewhere the snapshot already held every structure.
 */
const subjectScopeApplied = (setup: SetupResult, viewer: bigint | null): boolean => {
  if (viewer !== null) return playerScopeApplied(setup.store, viewer);
  const scope = setup.store.subscriptionScope().known;
  return scope !== undefined && (scope.visit !== undefined || scope.expedition === undefined);
};

/**
 * The player's own realm, opened as a spectator's before their account arrived. A realm of someone else's the player
 * opened (a visit, a shared link) is theirs to keep: this chooser never takes the session off it.
 */
const spectatesOwnRealm = (setup: SetupResult, state: AppStore, viewer: bigint | null): boolean => {
  if (!state.isSpectating || isExplicitSpectateSession() || viewer === null) return false;
  const selected = setup.store.get("Structure", {
    game_id: configManager.getActiveGameId(),
    entity_id: state.structureEntityId,
  });
  return selected?.owner === viewer;
};
