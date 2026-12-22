import { dayAtIndex, entityHomeNamespace, expeditionRealmSite, readExpeditionRules } from "@bibliothecadao/eternum";
import { nativeQuestConstants, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { BiomeType, getHexesWithinRadius, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { RELIC_KINDS, type RelicKind } from "@/ui/design-system/domain-icon-meaning";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { BANE_RULES } from "./bane-scenario";
import { deepScenario } from "./deep-scenario";
import { armyProgress, revealedTile, spireScenario } from "./spire-scenario";
import { realmSlotKey } from "@bibliothecadao/eternum/troop-stamina";

const BANE_DAY = 3;
const BANED_ASPECT = 2;
const CASTING_ASPECT = 1;
const OWN_DEEP_ASPECT = 1;
const RIVAL_HOME = 13n;
const RUNNING_RELICS: readonly (readonly RelicKind[])[] = [RELIC_KINDS, ...RELIC_KINDS.map((kind) => [kind])];
const RICH = 150_000n * RESOURCE_PRECISION_BIGINT;

type Hex = { col: number; row: number };

interface MapSignsMoment {
  daySpent?: number;
  liftsAfter?: number;
}

export const mapSignsScenario = (
  biome: BiomeType,
  { daySpent = 0.5, liftsAfter }: MapSignsMoment = {},
): LabScenario => {
  const spire = spireScenario(() => biome);
  const { store } = spire;
  const calendar = readExpeditionRules(store, 1)!;
  const baneDay = dayAtIndex(calendar, BANE_DAY);
  const startsAt = Math.floor(baneDay.start + (baneDay.end - baneDay.start) * daySpent);
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const opensOn = expeditionRealmSite(calendar, entityHomeNamespace(realm.entity_id), startsAt)!;
  const camp = hexesAround(opensOn, 2).filter(
    (hex) => (hex.col !== opensOn.col || hex.row !== opensOn.row) && !isTaken(store, hex),
  );
  store.applyFacts([
    ...landAround(store, opensOn, biome),
    ...RUNNING_RELICS.flatMap((running, index) =>
      armyInTheField(store, SPIRE_ARMY + index, camp[index * 2]!, index, startsAt).concat(
        runningRelics(SPIRE_ARMY + index, running, startsAt),
      ),
    ),
    { model: "HomeAspect", key: "0x5160", value: { game_id: 1, home: 7, aspect: BANED_ASPECT } },
    ...teamBane(BANED_ASPECT, BANE_DAY, "0x5161", liftsAt(startsAt, { liftsAfter })),
    ...everyResourceRich(store),
  ] as never);
  store.setSnapshot({ gameId: 1, complete: true, actor: spire.player, timestamp: startsAt });
  return { ...spire, startsAt, opensOn };
};

export const mapSignsDeepScenario = (ownTeamBane: Pick<MapSignsMoment, "liftsAfter"> | null = null): LabScenario => {
  const deep = deepScenario("grown");
  const { store, startsAt } = deep;
  const day = 1;
  const own = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const home = store.require("Structure", { game_id: 1, entity_id: own.owner });
  const at = store.entityOccupancy(1, SPIRE_ARMY)!;
  const [first, second] = hexesAround(at, 2).filter((hex) => !isTaken(store, hex));
  const rivals = [402, 403];
  const ownSlot = [...store.rows("RealmSlot")].find((slot) => slot.explorer_id === own.explorer_id)!;
  store.applyFacts([
    { model: "Structure", key: "0x5170", value: wire({ ...home, entity_id: RIVAL_HOME, owner: "0x444" }) },
    { model: "HomeAspect", key: "0x5171", value: { game_id: 1, home: String(RIVAL_HOME), aspect: BANED_ASPECT } },
    ...rivals.flatMap((id, index) => [
      {
        model: "ExplorerTroops",
        key: `0x5172${index}`,
        value: wire({
          ...own,
          explorer_id: id,
          owner: RIVAL_HOME,
          troops: { ...own.troops, stamina: { Slot: index } },
        }),
      },
      {
        model: "RealmSlot",
        key: `0x5176${index}`,
        value: wire({ ...ownSlot, day, structure_id: RIVAL_HOME, slot: index, explorer_id: id }),
      },
      { model: "ArmyDay", key: `0x5173${index}`, value: { game_id: 1, explorer_id: String(id), day: String(day) } },
      armyProgress(store, id),
      {
        model: "TileOccupancy",
        key: `0x5174${index}`,
        value: wire({ ...at, entity_id: id, ...[first, second][index]! }),
      },
    ]),
    ...runningRelics(SPIRE_ARMY, RELIC_KINDS, startsAt),
    ...runningRelics(399, RUNNING_RELICS[2]!, startsAt),
    ...runningRelics(rivals[0]!, RUNNING_RELICS[1]!, startsAt),
    ...teamBane(BANED_ASPECT, day, "0x5175"),
    ...(ownTeamBane ? baneOn(OWN_DEEP_ASPECT, day, "0x5177", BANED_ASPECT, liftsAt(startsAt, ownTeamBane)) : []),
  ] as never);
  return deep;
};

const liftsAt = (startsAt: number, { liftsAfter }: Pick<MapSignsMoment, "liftsAfter">) =>
  liftsAfter === undefined ? 0 : startsAt + liftsAfter;

const hexesAround = (centre: Hex, radius: number): Hex[] =>
  getHexesWithinRadius(centre.col, centre.row, radius).map(({ col, row }) => ({ col, row }));

const isTaken = (store: NativeFactStore, hex: Hex) =>
  [...store.rows("TileOccupancy")].some((tile) => Number(tile.col) === hex.col && Number(tile.row) === hex.row);

const landAround = (store: NativeFactStore, site: Hex, biome: BiomeType): LabFact[] =>
  [site, ...hexesAround(site, 4)].map((hex, index) => {
    const tile = { game_id: 1, alt: false, col: hex.col, row: hex.row };
    const fresh = revealedTile(`0x5150${index.toString(16)}`, hex, biome);
    const held = store.get("TileOpt", tile);
    return held ? { ...fresh, key: store.wireKeyOf("TileOpt", held)! } : fresh;
  });

const armyInTheField = (store: NativeFactStore, id: number, hex: Hex, slot: number, now: number): LabFact[] => {
  const template = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const occupancy = store.entityOccupancy(1, SPIRE_ARMY)!;
  const slotKey = realmSlotKey(template, 0);
  const armySlot = store.require("RealmSlot", slotKey);
  const kept = (model: "ExplorerTroops" | "ArmyDay", keys: object, fresh: string) =>
    (id === SPIRE_ARMY && store.wireKeyOf(model as never, keys as never)) || fresh;
  return [
    {
      model: "ExplorerTroops",
      key: kept("ExplorerTroops", { game_id: 1, explorer_id: BigInt(id) }, `0x5140${slot}`),
      value: wire({ ...template, explorer_id: id, troops: { ...template.troops, stamina: { Slot: slot } } }),
    },
    {
      model: "ArmyDay",
      key: kept("ArmyDay", { game_id: 1, explorer_id: BigInt(id) }, `0x5141${slot}`),
      value: { game_id: 1, explorer_id: String(id), day: String(BANE_DAY) },
    },
    {
      model: "RealmSlot",
      key: store.wireKeyOf("RealmSlot", realmSlotKey(template, slot)) ?? `0x5142${slot}`,
      value: wire({
        ...armySlot,
        day: BANE_DAY,
        slot,
        explorer_id: id,
        stamina: { amount: 40n, settled_at: now, remainder: 0 },
      }),
    },
    ...(id === SPIRE_ARMY
      ? [{ model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", occupancy)!, value: null }]
      : [armyProgress(store, id)]),
    { model: "TileOccupancy", key: `0x5143${slot}`, value: wire({ ...occupancy, entity_id: id, ...hex }) },
  ];
};

const runningRelics = (army: number, running: readonly RelicKind[], now: number): LabFact[] =>
  running.map((kind) => ({
    model: "ArmyRelicEffect",
    key: `0x5180${army.toString(16)}${RELIC_KINDS.indexOf(kind)}`,
    value: wire({ game_id: 1, explorer_id: army, kind, rank: 3, expires_at: now + 3_600 }),
  }));

const teamBane = (aspect: number, day: number, keys: string, endedAt = 0): LabFact[] => [
  { model: "BaneRules", key: `${keys}0`, value: BANE_RULES },
  { model: "FirstTeamBane", key: `${keys}1`, value: { game_id: 1, issued_day: 0 } },
  ...baneOn(aspect, day, keys, CASTING_ASPECT, endedAt),
];

const baneOn = (aspect: number, day: number, keys: string, source: number, endedAt = 0): LabFact[] => [
  {
    model: "TeamBane",
    key: `${keys}2`,
    value: { game_id: 1, aspect, day, source, issued_day: 0, quest: nativeQuestConstants.STAND },
  },
  { model: "BaneProgress", key: `${keys}3`, value: { game_id: 1, aspect, day, completed: 1, ended_at: endedAt } },
  { model: "AspectActivity", key: `${keys}4`, value: { game_id: 1, aspect, day: day - 1, active: 5 } },
];

const everyResourceRich = (store: NativeFactStore): LabFact[] =>
  [...store.rows("ResourceBalance")]
    .filter((row) => row.entity_id === 7n)
    .map((row) => ({
      model: "ResourceBalance",
      key: store.wireKeyOf("ResourceBalance", row)!,
      value: wire({ ...row, balance: RICH }),
    }));
