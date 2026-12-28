import { safeInteger } from "../utils/safe-integer";
import { BuildingType, type ID, type ResourcesIds, type TroopType } from "@bibliothecadao/types";
import type { GameClientSetup } from "../client/game-client";
import { configManager } from "../managers/config-manager";
import { isSharedChestStory } from "../sync/model-manifest";
import { divideByPrecision } from "../utils/utils";
import { siteKindOf } from "../utils/expeditions";
import type {
  BattleEventSystemUpdate,
  BattleTroops,
  BuildingSystemUpdate,
  ExplorerRewardSystemUpdate,
  PlacedFighter,
  SitePayoutSystemUpdate,
} from "./types";
import { battleSidesOf, fightSidesOf, isAmbush } from "./battle-sides";

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : undefined;
const integer = (value: unknown): number => {
  if (typeof value !== "number" && typeof value !== "string" && typeof value !== "bigint")
    throw new Error("Invalid native event integer");
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new Error("Invalid native event integer");
  return result;
};

/** Current facts drive scene updates; deduplicated runtime events drive transient effects. */
export class WorldUpdateListener {
  constructor(private readonly setup: GameClientSetup) {}

  get Buildings() {
    return {
      onBuildingUpdate: (structureId: ID, callback: (value: BuildingSystemUpdate) => void): (() => void) =>
        this.setup.store.subscribe((changes) => {
          for (const change of changes) {
            if (change.model !== "Building") continue;
            const row = change.current ?? change.previous;
            if (!row || row.game_id !== configManager.getActiveGameId() || row.structure_id !== BigInt(structureId))
              continue;
            callback({
              buildingType: change.current?.category ?? BuildingType.None,
              innerCol: row.inner_col,
              innerRow: row.inner_row,
              paused: change.current?.paused ?? false,
            });
          }
        }),
    };
  }

  private onStory(name: string, callback: (payload: Fields, event: Fields) => void): () => void {
    return this.setup.store.subscribeEvents((event) => {
      const story = event.model === "StoryEvent" ? fields(event.value) : undefined;
      if (!story || integer(story.game_id) !== configManager.getActiveGameId()) return;
      const payload = fields(fields(story.story)?.[name]);
      if (payload) callback(payload, story);
    });
  }

  get SitePayouts() {
    return {
      /**
       * The contract pays a site before emitting its winning battle. Pair them within that transaction only:
       * only shared receipts may legitimately end without their scoped battle. Other unpaired payouts are errors.
       */
      onSitePayout: (callback: (value: SitePayoutSystemUpdate) => void) => {
        let waiting: { transaction: string; clear: PaidSite; shared: boolean } | undefined;
        return this.setup.store.subscribeEvents((event) => {
          const value = event.value;
          if (integer(value.game_id) !== configManager.getActiveGameId()) return;
          const transaction = transactionOf(value);
          const unpaired = waiting?.transaction !== transaction ? waiting : undefined;
          if (unpaired) waiting = undefined;
          const story = event.model === "StoryEvent" ? fields(value.story) : undefined;
          const payload = fields(story?.SitePayout);
          const pet = fields(story?.PetFreed);
          if (payload) {
            const unanswered = waiting;
            waiting = undefined;
            waiting = { transaction, clear: paidSite(payload, value), shared: isSharedChestStory(value) };
            if (unanswered)
              throw new Error(`Site payout ${unanswered.clear.siteId} arrived without its winning battle`);
          } else if (
            pet &&
            waiting &&
            waiting.clear.siteId === integer(pet.site_id) &&
            waiting.clear.explorerId === integer(pet.explorer_id)
          ) {
            waiting.clear.freedPet = {
              home: integer(pet.structure_id),
              id: BigInt(String(pet.pet_id)),
              kind: integer(pet.kind),
              looks: BigInt(String(pet.looks)),
            };
          } else if (event.model === "BattleEvent" && waiting) {
            const payout = waiting;
            waiting = undefined;
            if (payout.clear.siteId !== integer(fightSidesOf(value).guardId))
              throw new Error(`Site payout ${payout.clear.siteId} arrived without its winning battle`);
            callback({ ...payout.clear, coord: siteTileOf(value) });
          }
          if (unpaired && !unpaired.shared)
            throw new Error(`Site payout ${unpaired.clear.siteId} arrived without its winning battle`);
        });
      },
    };
  }

  get ExplorerReward() {
    return {
      /** Each reveal's payout, a dormant spire's grant included: both tell the tile and what it paid. */
      onExplorerRewardEventUpdate: (callback: (value: ExplorerRewardSystemUpdate) => void) => {
        const report = (payload: Fields, event: Fields) => {
          const explorerId = integer(payload.explorer_id);
          const explorer = this.setup.store.get("ExplorerTroops", {
            game_id: configManager.getActiveGameId(),
            explorer_id: explorerId,
          });
          const owner = event.owner;
          callback({
            explorerId,
            explorerStructureId: explorer ? safeInteger(explorer.owner) : 0,
            explorerOwnerAddress: owner === undefined || owner === null ? null : BigInt(String(owner)),
            resourceId: integer(payload.resource_type) as ResourcesIds,
            rawAmount: BigInt(String(payload.amount)),
            amount: divideByPrecision(Number(payload.amount), false),
            coord: { x: integer(fields(payload.coord)?.x), y: integer(fields(payload.coord)?.y) },
            timestamp: integer(event.timestamp),
          });
        };
        const stopReveals = this.onStory("ExplorationReward", report);
        const stopSpires = this.onStory("SpireDiscovered", report);
        return () => {
          stopReveals();
          stopSpires();
        };
      },
    };
  }

  get BattleEvent() {
    return {
      onBattleUpdate: (callback: (value: BattleEventSystemUpdate) => void) =>
        this.setup.store.subscribeEvents((event) => {
          const battle = event.model === "BattleEvent" ? fields(event.value) : undefined;
          if (!battle || integer(battle.game_id) !== configManager.getActiveGameId()) return;
          const attackerId = integer(battle.attacker_id);
          const defenderId = integer(battle.defender_id);
          const attackerOwner = integer(battle.attacker_owner);
          const defenderOwner = integer(battle.defender_owner);
          const winnerId = integer(battle.winner_id);
          if (!Array.isArray(battle.max_reward)) throw new Error("Malformed battle rewards");
          const maxReward = battle.max_reward.map((value) => {
            const row = fields(value);
            if (!row) throw new Error("Malformed battle reward");
            return { resourceType: integer(row.resource_type), amount: divideByPrecision(Number(row.amount), false) };
          });
          callback({
            entityId: winnerId === attackerOwner ? attackerId : defenderId,
            battleData: {
              attackerId,
              defenderId,
              attackerOwner,
              defenderOwner,
              ambush: isAmbush(battle),
              placed: placedFighterOf(battle),
              ...rawTroopsOf(battle),
              maxReward,
              timestamp: integer(battle.timestamp),
            },
          });
        }),
    };
  }
}

const placedFighterOf = (battle: Fields): PlacedFighter => {
  const { attacker, defender } = battleSidesOf(battle);
  const [entityId, side] = isAmbush(battle) ? [battle.attacker_id, attacker] : [battle.defender_id, defender];
  const coord = fields(battle.coord);
  if (!coord) throw new Error("Malformed battle");
  return {
    entityId: integer(entityId),
    coord: { x: integer(coord.x), y: integer(coord.y) },
    troops: side.category as TroopType,
  };
};

const rawTroopsOf = (battle: Fields): { attacker: BattleTroops; defender: BattleTroops } => {
  const { attacker, defender } = battleSidesOf(battle);
  return {
    attacker: { before: Number(attacker.before), after: Number(attacker.after) },
    defender: { before: Number(defender.before), after: Number(defender.after) },
  };
};

/** The transaction that emitted an event: what ties a payout to its battle on the wire. */
const transactionOf = (event: Fields): string => {
  const hash = fields(event.event_position)?.transaction_hash;
  if (typeof hash !== "string") throw new Error("Native event without its transaction");
  return hash;
};

type PaidSite = Omit<SitePayoutSystemUpdate, "coord">;

/** What a SitePayout story says by itself: who cleared which site, and what it paid. */
const paidSite = (payload: Fields, story: Fields): PaidSite => {
  const kind = siteKindOf(integer(payload.category));
  const reward = siteReward(payload.reward);
  return {
    explorerId: integer(payload.explorer_id),
    siteId: integer(payload.site_id),
    ownerAddress: story.owner === undefined || story.owner === null ? null : BigInt(String(story.owner)),
    kind,
    reward,
  };
};

const siteTileOf = (battle: Fields): SitePayoutSystemUpdate["coord"] => {
  const coord = fields(battle.coord);
  if (!coord) throw new Error("Malformed battle");
  return { x: integer(coord.x), y: integer(coord.y) };
};

/** The receipt carries what was paid: a ruin's LORDS included, even when its chest expired and paid zero. */
const siteReward = (value: unknown): SitePayoutSystemUpdate["reward"] => {
  if (value === null) return null;
  const reward = fields(value);
  if (!reward) throw new Error("Malformed site reward");
  return {
    resourceId: integer(reward.resource_type) as ResourcesIds,
    amount: divideByPrecision(Number(reward.amount), false),
  };
};
