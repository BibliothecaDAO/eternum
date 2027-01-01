import {
  DEEP_PROGRESS,
  DEEP_RULES,
  deepBoardKinds,
  deepRingRates,
  deepRingRows,
} from "../../../../../packages/core/src/test-support/deep-rules";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { dayAtIndex, readExpeditionRules } from "@bibliothecadao/eternum";
import {
  deepCenter,
  deepGateTiles,
  deepLayout,
  nativeRuleConstants,
  type NativeFactStore,
} from "@bibliothecadao/eternum/game-client";
import { BiomeType, deepSites, getHexesWithinRadius, StructureType, TileOccupier } from "@bibliothecadao/types";
import { applySpireDiscovery, SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { type LabCommand, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { revealedTile, spireScenario } from "./spire-scenario";
import { answerTroopTransfer } from "@/testing/frontier/troop-transfer";
import { realmSlotKey } from "@bibliothecadao/eternum/troop-stamina";
import { spireLoreFact } from "@/ui/features/frontier/research/research-fixture";

const SHADOW_SITE = 380n;
const SETTLING_HELD_SITE = "warriorAltar" satisfies (typeof deepSites)[number]["key"];
export const HELD_SITE = "travellerAltar" satisfies (typeof deepSites)[number]["key"];

export const deepScenario = (variant: "grown" | "settling" | "crowded" | "unopened" | "base" = "base"): LabScenario => {
  const scenario = spireScenario();
  const { store } = scenario;
  const grown = variant === "grown" || variant === "settling";
  const day = grown || variant === "unopened" ? 1 : 0;
  const calendar = readExpeditionRules(store, 1)!;
  const startsAt = day === 0 ? scenario.startsAt : dayAtIndex(calendar, day).start;
  const size = grown ? 2 : 1;
  const points = grown ? [2, 0, 3, 1] : [0, 1, 2, 3];
  const { spacing } = release.definition.settlement;
  const center = deepCenter(spacing);
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: SPIRE_ARMY });
  const home = store.require("Structure", { game_id: 1, entity_id: army.owner });
  const slice = store.require("SliceRules", { game_id: 1 });
  const tickSeconds = Number(slice.tick_config.armies_tick_in_seconds);
  const tick = Math.floor(startsAt / tickSeconds);
  const slot = store.require("RealmSlot", realmSlotKey(army, 0));
  const at = store.entityOccupancy(1, SPIRE_ARMY)!;
  const [allyHome, fieldAlly] = [9n, 399n];
  const layout = deepLayout(spacing, DEEP_RULES, size);
  const kinds = deepBoardKinds(size, layout);
  const heldId = siteId(variant === "settling" ? SETTLING_HELD_SITE : HELD_SITE, size);
  const held = layout[Number(heldId) - FIRST_SITE]!;
  const { col: gateCol, row: gateRow } = deepGateTiles(DEEP_RULES, { size, points }, spacing)[0]!;
  const gate = { col: gateCol, row: gateRow };
  const first = variant === "crowded" ? gate : { col: held.col - 1, row: held.row };
  const second =
    variant === "crowded" ? { col: gate.col + 1, row: gate.row } : { col: held.col - 3, row: held.row - 1 };
  const facts: LabFact[] = [
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", army)!,
      value: wire({ ...army, troops: { ...army.troops, stamina: { Slot: 0 } } }),
    },
    {
      model: "RealmSlot",
      key: store.wireKeyOf("RealmSlot", slot)!,
      value: wire({
        ...slot,
        day,
        explorer_id: army.explorer_id,
        stamina: {
          amount: BigInt(slice.troop_stamina_config.stamina_attack_req),
          settled_at: startsAt - tickSeconds,
          remainder: 0,
        },
      }),
    },
    { model: "DeepProgress", key: "0xdee00", value: { game_id: 1, ...DEEP_PROGRESS } },
    { model: "DeepRules", key: "0xdee0", value: { game_id: 1, ...DEEP_RULES } },
    ...deepRingRows(1).map((row, index) => ({ model: "DeepRing", key: `0xdeef${index}`, value: row })),
    { model: "DeepDay", key: "0xdee10", value: wire({ game_id: 1, day: 0n, size: 1, points: [0, 1, 2, 3] }) },
    ...(grown ? [{ model: "DeepDay", key: "0xdee11", value: wire({ game_id: 1, day: 1n, size, points }) }] : []),
    {
      model: "DeepShadow",
      key: "0xdee12",
      value: wire({ game_id: 1, aspect: 1, day: BigInt(day), site_id: SHADOW_SITE, beaten: true, joining: 0n }),
    },
    { model: "HomeAspect", key: "0xdee1", value: { game_id: 1, home: String(home.entity_id), aspect: 1 } },
    { model: "HomeAspect", key: "0xdee2", value: { game_id: 1, home: String(allyHome), aspect: 1 } },
    { model: "Structure", key: "0xdee3", value: wire({ ...home, entity_id: allyHome, owner: "0x222" }) },
    { model: "DeepArmy", key: "0xdee7", value: { game_id: 1, explorer_id: SPIRE_ARMY, last_tick: String(tick) } },
    { model: "DeepTick", key: "0xdee4", value: { game_id: 1, paid_tick: String(tick) } },
    {
      model: "GarrisonSlot",
      key: "0xdee8",
      value: { game_id: 1, structure_id: String(heldId), slot: 1, home: String(allyHome) },
    },
    {
      model: "Guard",
      key: "0xdee5",
      value: wire({
        game_id: 1,
        structure_id: heldId,
        slot: 1,
        troops: army.troops,
        destroyed_tick: 0,
        oaths: 0,
      }),
    },
    { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", at)!, value: null },
    { model: "TileOccupancy", key: "0xdee9", value: wire({ ...at, ...first }) },
    // A second ally, in the field beside the player's army: it is drawn as an ally, not as a guard.
    { model: "ExplorerTroops", key: "0xdef1", value: wire({ ...army, explorer_id: fieldAlly, owner: allyHome }) },
    { model: "ArmyDay", key: "0xdef2", value: { game_id: 1, explorer_id: String(fieldAlly), day: String(day) } },
    {
      model: "ArmyProgress",
      key: "0xdef4",
      value: wire({
        ...store.require("ArmyProgress", { game_id: 1, explorer_id: SPIRE_ARMY }),
        explorer_id: fieldAlly,
      }),
    },
    {
      model: "TileOccupancy",
      key: "0xdef3",
      value: wire({ ...at, entity_id: fieldAlly, ...second }),
    },
  ];
  const visible = variant === "settling" ? layout.slice(0, 13) : layout;
  for (const [place, { ring, col, row }] of visible.entries()) {
    const kind = kinds[place]!;
    const entityId = BigInt(FIRST_SITE + place);
    const held = entityId === heldId;
    const rolled = variant !== "unopened" && (variant !== "settling" || place < 11);
    facts.push(
      {
        model: "Structure",
        key: `0xdeed${place}`,
        value: wire({
          ...home,
          entity_id: entityId,
          owner: held ? home.owner : 0n,
          base: {
            ...home.base,
            category: StructureType.DeepSite,
            level: 0,
            troop_max_explorer_count: 0,
            troop_max_guard_count: nativeRuleConstants.DEEP_GUARD_SLOTS,
          },
        }),
      },
      {
        model: "DeepSite",
        key: `0xdeea${place}`,
        value: {
          game_id: 1,
          entity_id: String(entityId),
          kind,
          ring,
          day: rolled ? String(day) : "0",
          aspect: held ? 1 : 0,
        },
      },
      {
        model: "TileOccupancy",
        key: `0xdeeb${place}`,
        value: {
          game_id: 1,
          entity_id: String(entityId),
          col,
          row,
          alt: false,
          category: TileOccupier.DeepSite,
          is_structure: true,
        },
      },
    );
    if (!held)
      facts.push({
        model: "Guard",
        key: `0xdeec${place}`,
        value: wire({
          game_id: 1,
          structure_id: entityId,
          slot: 0,
          troops: {
            ...army.troops,
            category: DEEP_RULES.beasts[kind]!.bow ? "Archer" : "Knight",
            count: BigInt(deepRingRates(size, ring).guard),
          },
          destroyed_tick: 0,
          oaths: 0,
        }),
      });
  }
  if (day > 0) {
    const armyDay = store.require("ArmyDay", { game_id: 1, explorer_id: army.explorer_id });
    facts.push({
      model: "ArmyDay",
      key: store.wireKeyOf("ArmyDay", armyDay)!,
      value: wire({ ...armyDay, day: BigInt(day) }),
    });
  }
  facts.push(spireLoreFact(army.owner));
  store.applyFacts(facts as never);
  store.setSnapshot({ gameId: 1, complete: true, actor: scenario.player, timestamp: startsAt });
  return {
    ...scenario,
    startsAt,
    opensOn: variant === "crowded" ? gate : center,
    answer: answerDeepCommand,
  };
};

const answerDeepCommand = (command: LabCommand, chain: NativeFactStore, now: number): LabFact[] => {
  const answered = answerTroopTransfer(command, chain, now);
  if (!answered) throw new Error(`The Deep lab does not apply ${command.kind}`);
  return answered;
};

export const deepSpireScenario = (variant: "grown" | "settling" | "unopened" = "settling"): LabScenario => {
  const scenario = deepScenario(variant);
  const { store, startsAt } = scenario;
  const { spire } = applySpireDiscovery(store, 2, startsAt);
  store.applyFacts([
    { model: "DeepArmy", key: "0xdee7", value: null },
    ...getHexesWithinRadius(spire.col, spire.row, 4).map((hex, index) =>
      revealedTile(`0x6de${index.toString(16)}`, hex, BiomeType.Underground),
    ),
  ] as never);
  return {
    ...scenario,
    opensOn: spire,
    answer: (command, chain, now) => {
      if (command.kind === "EnterDepth" && variant !== "grown") throw new Error("Deep is settling, try again");
      return command.kind === "EnterDepth" ? [] : answerDeepCommand(command, chain, now);
    },
  };
};

const FIRST_SITE = 800;

export const siteId = (key: (typeof deepSites)[number]["key"], size = 1): bigint => {
  const kind = deepSites.find((site) => site.key === key)!.id;
  const place = deepBoardKinds(size, deepLayout(release.definition.settlement.spacing, DEEP_RULES, size)).indexOf(kind);
  if (place < 0) throw new Error(`The Deep of size ${size} has no ${key}`);
  return BigInt(FIRST_SITE + place);
};
