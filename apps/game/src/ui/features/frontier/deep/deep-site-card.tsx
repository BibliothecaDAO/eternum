import { GUARD_MODELS } from "@bibliothecadao/eternum/game-client";
import { useCallback, useMemo } from "react";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { type ChainTick, useNativeRevision, useTickSelection } from "@/hooks/helpers/use-native-facts";
import type { TileSpatialRenderable } from "@bibliothecadao/eternum/game-sync";
import { useQuery } from "@/hooks/helpers/use-query";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useAccountAddress } from "@/hooks/store/use-account-store";
import { nextOnceApplied, type SentCommand } from "@/sync/action-outcome";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useWorldSpatialTiles } from "@/hooks/use-world-spatial-tiles";
import { usePlayerNames } from "@/hooks/use-player-profile";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { words } from "@/ui/design-system/kit/words";
import { staminaShortfall } from "@/ui/design-system/kit/reasons";
import { toast } from "@/ui/features/event-feed/notify";
import { survivorsOfCapture } from "@/ui/features/military/battle/fight-forecast";
import {
  armyOaths,
  getBlockTimestamp,
  antidoteRankAtTick,
  configManager,
  deepLossForArmy,
  forecastAttack,
  isViewerOwner,
  multiplyByPrecision,
  oathAttackStamina,
} from "@bibliothecadao/eternum";
import {
  currentArmy,
  deepAlliesGarrison,
  deepTroopsLife,
  homeAspect,
  isBesideDeepSite,
  readDeepMap,
  readDeepSite,
  safeInteger,
  nativeRuleConstants,
  viewerAspects,
  deepSiteHolder,
  type DeepSiteView as Site,
  type NativeFactStore,
} from "@bibliothecadao/eternum/game-client";
import {
  catalogAspectId,
  deepSites,
  formatDuration,
  getDirectionBetweenAdjacentHexes,
  RESOURCE_PRECISION,
  type TroopTier,
} from "@bibliothecadao/types";
import { isCovered, useArmyStamina, useOrderAt } from "../hud/army-order";
import { armyStaminaCosts, troopFigures } from "../deploy/troop-figures";
import { useApproachTile } from "../sites/approach";
import { readDeepSiteFight } from "../sites/site-card-plan";
import { STAMINA_MODELS } from "@bibliothecadao/eternum/troop-stamina";
import { usePickArmy } from "../army/army-opens";
import {
  activeGuardRelics,
  guardTheTake,
  plainTransferBody,
  readArmyTransferLoadout,
  readGuardTransferLoadout,
} from "../troop-transfer-review";
import { useSelectedOwnArmy } from "../sites/selected-army";
import { readDeepOrderBlock } from "./deep-order-block";
import { readDeepSitePays } from "./deep-site-faces";
import {
  DeepSiteView,
  type DeepBlock,
  type DeepTransfer,
  type DeepGarrisonSlot,
  type DeepGuard,
  type DeepOrder,
  type DeepRates,
  type DeepSide,
} from "./deep-site-view";
import type { SoundId } from "@/audio/config/registry";
import { playOnApplied } from "@/audio/sound-cues";

const MODELS = [
  ...STAMINA_MODELS,
  ...GUARD_MODELS,
  "DeepSite",
  "DeepDay",
  "DeepTick",
  "GarrisonSlot",
  "ArmyRelicEffect",
  "ArmyRelics",
  "AltarBar",
  "RaceRules",
  "BaneRules",
  "RaceMember",
] as const;

const lastDeepSites = new WeakMap<NativeFactStore, Site[]>();

export function useSelectedDeepSite(): Site | null {
  const { isMapView } = useQuery();
  const selected = useUIStore((state) => state.selectedHex);
  const hexes = useMemo(() => (selected ? [selected] : []), [selected]);
  const [tile] = useWorldSpatialTiles(hexes);
  const shown = isMapView && tile ? tile : null;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) => readSelectedDeepSite(store, shown, defaultTick),
    [shown],
  );
  return useTickSelection(MODELS, select);
}

function readSelectedDeepSite(store: NativeFactStore, tile: TileSpatialRenderable | null, now: number): Site | null {
  const game_id = configManager.getActiveGameId();
  if (!tile || !store.get("DeepSite", { game_id, entity_id: tile.occupierId })) {
    lastDeepSites.delete(store);
    return null;
  }
  const map = readDeepMap(store, now, game_id);
  if ("sites" in map) lastDeepSites.set(store, map.sites);
  if (map.status === "none") lastDeepSites.delete(store);
  const sites = "sites" in map ? map.sites : map.status === "syncing" ? lastDeepSites.get(store) : undefined;
  return sites?.find((site) => site.gameId === game_id && site.id === BigInt(tile.occupierId)) ?? null;
}

export function DeepSiteCard({ site, onClose }: { site: Site; onClose: () => void }) {
  const { setup, account } = useGame();
  const selected = useSelectedOwnArmy();
  const address = useAccountAddress();
  const pickArmy = usePickArmy();
  const names = usePlayerNames();
  const now = useCurrentDefaultTick();
  useNativeRevision(MODELS);
  const game_id = configManager.getActiveGameId();
  const viewer: Viewer = { address, aspects: viewerAspects(setup.store, game_id, address) };
  const guard = guardView(setup.store, game_id, site, viewer, names.text, now);
  const userId = selected ? safeInteger(selected.army.explorer_id) : null;
  const busy = useInFlight("army", userId)?.order;
  const tile = { col: site.position.x, row: site.position.y, alt: site.position.alt };
  const adjacent = selected !== null && isBesideDeepSite(selected.armyTile, site);
  const guards = guard.kind === "taken" && (guard.side === "own" || guard.side === "ally");
  const need =
    guards || selected === null
      ? 0
      : oathAttackStamina(armyOaths(setup.store, selected.army), configManager.getCombatConfig().stamina_attack_req);
  const stamina = useArmyStamina(userId, need);
  const block = selectionBlock(setup.store, game_id, site, selected);
  const dayBlock = readDeepOrderBlock(setup.store, game_id, now);
  const approach = useOrderAt(useApproachTile(tile, !dayBlock && !block && !adjacent));
  const send = async (order: "attack" | "move", call: () => Promise<SentCommand>, appliedSound?: SoundId) => {
    if (userId === null || !account.account) return;
    try {
      const sent = await sendOnce("army", userId, { order }, call);
      if (appliedSound) playOnApplied(appliedSound)(sent);
    } catch (error) {
      toast.failed(error, words.deep.orderFailed);
    }
  };
  const attack = () =>
    send("attack", () =>
      setup.systemCalls.attack_explorer_vs_guard({
        signer: account.account!,
        explorer_id: userId!,
        structure_id: safeInteger(site.id),
      }),
    );
  const guardsAfterTake =
    selected && adjacent && !block && !dayBlock && !guards
      ? takeGuard(setup.store, game_id, site, selected, now)
      : undefined;
  const guardWholeArmy = () => {
    const army = readArmyBody(setup.store, game_id, userId!, getBlockTimestamp().currentDefaultTick);
    const { expectation } = guardTheTake(army);
    return setup.systemCalls.explorer_guard_swap({
      signer: account.account!,
      from_explorer_id: userId!,
      to_structure_id: safeInteger(site.id),
      to_structure_direction: getDirectionBetweenAdjacentHexes(selected!.armyTile, {
        col: site.position.x,
        row: site.position.y,
      })!,
      to_guard_slot: freeGuardSlot([])!,
      count: multiplyByPrecision(army.count),
      ...expectation,
    });
  };
  const isHeldByArmy = () => {
    const taken = readDeepSite(setup.store, getBlockTimestamp().currentDefaultTick, site.id, game_id);
    return taken !== undefined && taken.aspect === homeAspect(setup.store, game_id, selected!.army.owner);
  };
  const takeAndGuard = () =>
    send("attack", () =>
      nextOnceApplied(
        setup.systemCalls.attack_explorer_vs_guard({
          signer: account.account!,
          explorer_id: userId!,
          structure_id: safeInteger(site.id),
        }),
        isHeldByArmy,
        guardWholeArmy,
      ),
    );
  const act = (guarding: boolean) => (guarding && guardsAfterTake ? takeAndGuard() : attack());
  const move: DeepOrder | undefined = approach
    ? {
        kind: "move",
        prices: [
          { of: "stamina", amount: approach.stamina.cost },
          { of: "wheat", amount: approach.wheat.cost },
        ],
        onMove: () => requestOrderAt(approach.target),
      }
    : undefined;
  const attackOrder = (): DeepOrder | DeepBlock => {
    if (busy === "attack")
      return {
        kind: "attack",
        verb: defended(site) ? "attack" : "take",
        stamina: need || undefined,
        busy,
        onAct: act,
      };
    return (
      block ??
      (adjacent
        ? stamina && isCovered(stamina)
          ? {
              kind: "attack",
              verb: defended(site) ? "attack" : "take",
              stamina: need || undefined,
              guard: guardsAfterTake,
              busy,
              onAct: act,
            }
          : { kind: "short", line: staminaShortfall(stamina?.held, need, stamina?.wait) }
        : (move ?? "pickArmy"))
    );
  };
  const guardOrder = (): DeepOrder | DeepBlock => {
    if (!mayGuard(setup.store, game_id, site, viewer)) return "ownerOnly";
    if (block === "otherDay" || block === "noTroops") return block;
    if (!selected || !adjacent) return (selected && move) || "noAdjacent";
    const plan = transferPlan(setup.store, game_id, site, selected, viewer);
    if (plan.kind !== "ready") return plan.kind;
    if (plan.guard <= 0 && plan.withdraw <= 0) return "slotsFull";
    const from = { col: selected.armyTile.col, row: selected.armyTile.row };
    const at = { col: site.position.x, row: site.position.y };
    const armyId = userId!;
    const readTransfer: (withdrawing: boolean, targetSlot: number) => ReturnType<DeepTransfer["read"]> = (
      withdrawing,
      targetSlot,
    ) => {
      const clock = getBlockTimestamp().currentDefaultTick;
      const currentSite = readDeepSite(setup.store, clock, site.id, game_id);
      const army = readArmyBody(setup.store, game_id, armyId, clock);
      const { count } = army;
      const holder = currentSite?.garrisons.find((each) => each.slot === targetSlot);
      const own = holder?.home === selected.army.owner;
      const slot = {
        ...plainTransferBody("deep-slot", Number(holder?.troops.count ?? 0n) / RESOURCE_PRECISION),
        loadout: readGuardTransferLoadout(holder, clock),
      };
      const source = withdrawing ? { ...slot, count: own ? slot.count : 0 } : army;
      const target = withdrawing ? army : slot;
      const cap = slotCap(setup.store, game_id, selected.army.owner, selected.army.troops.tier);
      const most = Math.min(source.count, Math.max(0, cap - target.count));
      return {
        source,
        target,
        most,
        lastGuard: currentSite?.garrisons.length === 1,
        waiting: army.waiting === true,
        known: army.known && Boolean(currentSite) && (!holder || own),
        taken: Boolean(holder && !own),
        armyLabel:
          count > 0
            ? words.deep.transferArmy(count, selected.army.troops.category)
            : words.deep.transferArmy(
                Number(selected.army.troops.count) / RESOURCE_PRECISION,
                selected.army.troops.category,
              ),
      };
    };
    const applyTransfer = async (call: () => Promise<SentCommand>, sound: SoundId) => {
      if (!account.account) return null;
      return sendOnce("army", armyId, { order: "move", keepCardOnFailure: true }, call).then(playOnApplied(sound));
    };
    return {
      kind: "guard",
      reinforce: plan.own,
      troops: { category: selected.army.troops.category, tier: selected.army.troops.tier },
      busy,
      guard:
        plan.guard > 0
          ? {
              most: plan.guard,
              slot: plan.slot,
              read: (slot) => readTransfer(false, slot),
              onRelics: () => pickArmy(armyId),
              onSwear: () => pickArmy(armyId),
              onSend: (amount, slot, expectation) =>
                applyTransfer(
                  () =>
                    setup.systemCalls.explorer_guard_swap({
                      signer: account.account!,
                      from_explorer_id: armyId,
                      to_structure_id: safeInteger(site.id),
                      to_structure_direction: getDirectionBetweenAdjacentHexes(from, at)!,
                      to_guard_slot: slot,
                      count: multiplyByPrecision(amount),
                      ...expectation,
                    }),
                  "deep.guard",
                ),
            }
          : undefined,
      withdraw:
        plan.withdraw > 0
          ? {
              most: plan.withdraw,
              slot: plan.slot,
              read: (slot) => readTransfer(true, slot),
              onSwear: () => pickArmy(armyId),
              onSend: (amount, slot, expectation) =>
                applyTransfer(
                  () =>
                    setup.systemCalls.guard_explorer_swap({
                      signer: account.account!,
                      from_structure_id: safeInteger(site.id),
                      from_guard_slot: slot,
                      to_explorer_id: armyId,
                      to_explorer_direction: getDirectionBetweenAdjacentHexes(at, from)!,
                      count: multiplyByPrecision(amount),
                      ...expectation,
                    }),
                  "unit.march",
                ),
            }
          : undefined,
    };
  };
  const order: DeepOrder | DeepBlock = dayBlock ?? (guards ? guardOrder() : attackOrder());
  const catalog = deepSites.find((kind) => kind.id === site.kind)!;
  return (
    <DeepSiteView
      site={catalog.key}
      ring={site.ring}
      rates={siteRates(setup.store, game_id, site, selected)}
      guard={guard}
      fight={
        !dayBlock && !guards && selected && defended(site)
          ? readDeepSiteFight(setup.store, site, { army: selected.army, timestamp: now })
          : undefined
      }
      figures={troopFigures(setup.store, game_id)}
      attackerStamina={selected ? armyStaminaCosts(setup.store, selected.army) : undefined}
      order={order}
      onClose={onClose}
    />
  );
}

type Selected = ReturnType<typeof useSelectedOwnArmy>;
type Viewer = { address: bigint | null; aspects: Set<number> };

const defended = (site: Site) => site.beastTroops > 0n || site.garrisons.length > 0;

function mayGuard(store: NativeFactStore, game_id: number, site: Site, viewer: Viewer): boolean {
  return deepAlliesGarrison(store, game_id, site.kind) || isViewerOwner(deepSiteHolder(store, site), viewer.address);
}

function slotCap(store: NativeFactStore, game_id: number, home: bigint, tier: TroopTier): number {
  return configManager.getMaxArmySize(store.require("Structure", { game_id, entity_id: home }).base.level, tier);
}

type TransferPlan =
  | { kind: "ready"; slot: number; own: boolean; guard: number; withdraw: number }
  | { kind: "alreadyGuarding" }
  | { kind: "slotsFull" };

function transferPlan(
  store: NativeFactStore,
  game_id: number,
  site: Site,
  selected: NonNullable<Selected>,
  viewer: Viewer,
): TransferPlan {
  const { troops, owner: home } = selected.army;
  const army = Number(troops.count) / RESOURCE_PRECISION;
  const cap = slotCap(store, game_id, home, troops.tier);
  const own = site.garrisons.find(
    (each) =>
      each.home === home ||
      isViewerOwner(store.require("Structure", { game_id, entity_id: each.home }).owner, viewer.address),
  );
  if (own && (own.home !== home || own.troops.category !== troops.category || own.troops.tier !== troops.tier)) {
    return { kind: "alreadyGuarding" };
  }
  const slot = own?.slot ?? freeGuardSlot(site.garrisons);
  if (slot === undefined) return { kind: "slotsFull" };
  const held = own ? Number(own.troops.count) / RESOURCE_PRECISION : 0;
  return {
    kind: "ready",
    slot,
    own: own !== undefined,
    guard: Math.min(army, Math.max(0, cap - held)),
    withdraw: Math.min(held, Math.max(0, cap - army)),
  };
}

function freeGuardSlot(garrisons: Site["garrisons"]): number | undefined {
  const taken = new Set(garrisons.map((each) => each.slot));
  return Array.from(
    { length: nativeRuleConstants.DEEP_GUARD_SLOTS },
    (_, index) => nativeRuleConstants.DEEP_GUARD_SLOTS - 1 - index,
  ).find((slot) => !taken.has(slot));
}

function takeGuard(store: NativeFactStore, game_id: number, site: Site, selected: NonNullable<Selected>, now: number) {
  const explorer_id = selected.army.explorer_id;
  const forecast = forecastAttack(store, { game_id, entity_id: explorer_id }, { game_id, entity_id: site.id }, now);
  const survivors = survivorsOfCapture(forecast);
  if (survivors <= 0) return undefined;
  return guardTheTake({ ...readArmyBody(store, game_id, safeInteger(explorer_id), now), count: survivors }).guard;
}

function readArmyBody(store: NativeFactStore, game_id: number, explorer_id: number, clock: number) {
  const latest = store.get("ExplorerTroops", { game_id, explorer_id });
  const resolved = latest ? currentArmy(store, latest, clock) : undefined;
  const count = Number(resolved?.troops.count ?? 0n) / RESOURCE_PRECISION;
  const read = count > 0 ? readArmyTransferLoadout(store, game_id, explorer_id, clock) : null;
  return { ...plainTransferBody("army", count), ...read, known: read !== null };
}

function siteRates(store: NativeFactStore, game_id: number, site: Site, selected: Selected): DeepRates | null {
  const deep = store.require("DeepRules", { game_id });
  const pays = readDeepSitePays(store, game_id, site.kind);
  if (!pays) return null;
  const holder =
    site.aspect !== 0 ? site.aspect : selected ? homeAspect(store, game_id, selected.army.owner) : undefined;
  let bar: DeepRates["bar"] = null;
  if (pays.includes("bar") && holder !== undefined) {
    const reading = store.requireOrAbsent("AltarBar", { game_id, aspect: holder });
    if (!reading.known) return null;
    bar = { perTick: site.buildingPay, charge: reading.known.charge, threshold: deep.altar_threshold };
  }
  return {
    tickSeconds: Number(store.require("SliceRules", { game_id }).tick_config.armies_tick_in_seconds),
    baseDrain: Number(deep.loss_per_tick) / RESOURCE_PRECISION,
    glory: pays.includes("glory") ? site.buildingPay : 0,
    height: pays.includes("height") ? site.buildingPay : 0,
    essence: pays.includes("essence") ? Number(deep.core_per_tick) / RESOURCE_PRECISION : 0,
    labor: pays.includes("labor") ? Number(deep.mine_per_tick) / RESOURCE_PRECISION : 0,
    bar,
  };
}

function selectionBlock(
  store: NativeFactStore,
  game_id: number,
  site: Site,
  selected: Selected,
): DeepBlock | undefined {
  if (!selected) return "pickArmy";
  const key = { game_id, explorer_id: selected.army.explorer_id };
  if (store.require("ArmyDay", key).day !== BigInt(site.day)) return "otherDay";
  if (selected.army.troops.count === 0n) return "noTroops";
  return undefined;
}

function guardView(
  store: NativeFactStore,
  game_id: number,
  site: Site,
  viewer: Viewer,
  nameOf: (address: bigint) => string,
  now: number,
): DeepGuard {
  if (site.beastTroops > 0n)
    return {
      kind: "beast",
      troops: Number(site.beastTroops) / RESOURCE_PRECISION,
      category: site.beastCategory,
    };
  if (site.aspect === 0) return { kind: "open" };
  const baseLoss = store.require("DeepRules", { game_id }).loss_per_tick;
  const interval = store.require("SliceRules", { game_id }).tick_config.armies_tick_in_seconds;
  const nextTick = BigInt(Math.floor(now)) / interval + 1n;
  const projections = site.garrisons.map((garrison) => {
    const rank = antidoteRankAtTick(garrison.antidote, nextTick, interval);
    const loss = deepLossForArmy(garrison.oaths, baseLoss, rank);
    const paid = garrison.troops.count > loss ? garrison.troops.count - loss : 0n;
    return { garrison, loss, paid };
  });
  const total = projections.reduce((sum, { paid }) => sum + paid, 0n);
  const slots = projections.map(({ garrison, loss, paid }): DeepGarrisonSlot => {
    const homeOwner = store.require("Structure", { game_id, entity_id: garrison.home }).owner;
    const aspect = homeAspect(store, game_id, garrison.home);
    return {
      slot: garrison.slot,
      ownerName: nameOf(homeOwner),
      aspectId: catalogAspectId(aspect),
      side: sideFor(homeOwner, aspect, viewer),
      troops: { category: garrison.troops.category, tier: garrison.troops.tier },
      oaths: garrison.oaths,
      relics: activeGuardRelics(garrison, now),
      count: Number(garrison.troops.count) / RESOURCE_PRECISION,
      drain: Number(loss) / RESOURCE_PRECISION,
      cap: slotCap(store, game_id, garrison.home, garrison.troops.tier),
      share: total === 0n ? 0 : Number((paid * 100n) / total),
      timeLeft: formatDuration(
        deepTroopsLife(
          store,
          game_id,
          garrison.troops.count,
          deepLossForArmy(garrison.oaths, baseLoss, 0),
          now,
          garrison.antidote && {
            reducedLoss: deepLossForArmy(garrison.oaths, baseLoss, garrison.antidote.rank),
            expiresAt: Number(garrison.antidote.expires_at),
          },
        ).secondsLeft,
      ),
    };
  });
  const owner = deepSiteHolder(store, site);
  const mine = site.garrisons.find((_, index) => slots[index]!.side === "own");
  const side = mine ? "own" : sideFor(owner, site.aspect, viewer);
  const gloryHome =
    mine?.home ??
    (side === "own" || side === "ally" ? viewerHomeInAspect(store, game_id, viewer.address, site.aspect) : undefined);
  return {
    kind: "taken",
    ownerName: nameOf(owner),
    aspectId: catalogAspectId(site.aspect),
    side,
    slots,
    mayAdd: mayGuard(store, game_id, site, viewer),
    alliesMayGuard: deepAlliesGarrison(store, game_id, site.kind),
    gloryWon: gloryHome === undefined ? undefined : confirmedGlory(store, game_id, gloryHome, mine !== undefined),
  };
}

function sideFor(owner: bigint, aspect: number, viewer: Viewer): DeepSide {
  if (isViewerOwner(owner, viewer.address)) return "own";
  if (viewer.aspects.has(aspect)) return "ally";
  return viewer.aspects.size > 0 ? "rival" : "held";
}

function viewerHomeInAspect(
  store: NativeFactStore,
  game_id: number,
  address: bigint | null,
  aspect: number,
): bigint | undefined {
  if (address === null) return undefined;
  return [...store.structuresOwnedBy(game_id, address)].find(
    (structure) => store.get("HomeAspect", { game_id, home: structure.entity_id })?.aspect === aspect,
  )?.entity_id;
}

function confirmedGlory(
  store: NativeFactStore,
  game_id: number,
  home: bigint,
  includeZero: boolean,
): number | undefined {
  const member = store.requireOrAbsent("RaceMember", { game_id, entity_id: home });
  if (!member.known) return undefined;
  if (!includeZero && member.known.glory === 0n) return undefined;
  return Number(member.known.glory) / RESOURCE_PRECISION;
}
