import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { dayAtIndex, learnResearch, readExpeditionRules, researchTier } from "@bibliothecadao/eternum";
import {
  deepCenter,
  deepGateTiles,
  deepLayout,
  nativeRuleConstants,
  nativeResearchConstants,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import {
  BiomeType,
  deepSites,
  getHexesWithinRadius,
  StructureType,
  TileOccupier,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { applySpireDiscovery, SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { type LabCommand, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { revealedTile, spireScenario } from "./spire-scenario";
import { answerTroopTransfer } from "@/testing/frontier/troop-transfer";

export const HELD_SITE = "altar" satisfies (typeof deepSites)[number]["key"];

export const deepScenario = (
  variant: "grown" | "middle" | "settling" | "crowded" | "unopened" | "base" = "base",
): LabScenario => {
  const scenario = spireScenario();
  const { store } = scenario;
  const grown = variant === "grown" || variant === "middle" || variant === "settling";
  const day = grown || variant === "unopened" ? 1 : 0;
  const calendar = readExpeditionRules(store, 1)!;
  const startsAt = day === 0 ? scenario.startsAt : dayAtIndex(calendar, day).start;
  const size = variant === "middle" ? 2 : grown ? 3 : 1;
  const points = grown ? [2, 0, 3, 1] : [0, 1, 2, 3];
  const spacing = store.require("SettlementRules", { game_id: 1 }).spacing;
  const center = deepCenter(spacing);
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: SPIRE_ARMY });
  const home = store.require("Structure", { game_id: 1, entity_id: army.owner });
  const slice = store.require("SliceRules", { game_id: 1 });
  const tickSeconds = Number(slice.tick_config.armies_tick_in_seconds);
  const tick = Math.floor(startsAt / tickSeconds);
  const slot = store.require("ArmySlot", { game_id: 1, structure_id: army.owner, epoch: 0n, slot: 0 });
  const at = store.entityOccupancy(1, SPIRE_ARMY)!;
  const [allyHome, fieldAlly] = [9n, 399n];
  const rules = seasonOneDeepRules();
  const layout = deepLayout(spacing, rules, size);
  const held = layout[Number(siteId(HELD_SITE)) - 800]!;
  const { col: gateCol, row: gateRow } = deepGateTiles(rules, { size, points }, spacing)[0]!;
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
      model: "ArmySlot",
      key: day === 0 ? store.wireKeyOf("ArmySlot", slot)! : "0xdee12",
      value: wire({
        ...slot,
        epoch: BigInt(day),
        explorer_id: army.explorer_id,
        stamina: { amount: 40n, settled_at: startsAt - tickSeconds, remainder: 0 },
      }),
    },
    { model: "DeepRules", key: "0xdee0", value: wire(rules) },
    { model: "DeepDay", key: "0xdee10", value: wire({ game_id: 1, day: 0n, size: 1, points: [0, 1, 2, 3] }) },
    ...(grown ? [{ model: "DeepDay", key: "0xdee11", value: wire({ game_id: 1, day: 1n, size, points }) }] : []),
    { model: "HomeAspect", key: "0xdee1", value: { game_id: 1, home: String(home.entity_id), aspect: 1 } },
    { model: "HomeAspect", key: "0xdee2", value: { game_id: 1, home: String(allyHome), aspect: 1 } },
    { model: "Structure", key: "0xdee3", value: wire({ ...home, entity_id: allyHome, owner: "0x222" }) },
    { model: "DeepArmy", key: "0xdee7", value: { game_id: 1, explorer_id: SPIRE_ARMY, last_tick: String(tick) } },
    { model: "DeepTick", key: "0xdee4", value: { game_id: 1, paid_tick: String(tick) } },
    {
      model: "GarrisonSlot",
      key: "0xdee8",
      value: { game_id: 1, structure_id: String(siteId(HELD_SITE)), slot: 1, home: String(allyHome) },
    },
    {
      model: "Guard",
      key: "0xdee5",
      value: wire({
        game_id: 1,
        structure_id: siteId(HELD_SITE),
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
  const { DEEP_FOUNDATION: archive, DEEP_CORE: core, DEEP_MINE: mine, DEEP_ALTAR: altar } = nativeRuleConstants;
  const interior = [core, mine, altar, core, mine, archive];
  const outer = [core, mine, altar, core, mine, altar];
  const ringPositions = Array.from({ length: size + 2 }, () => 0);
  const visible = variant === "settling" ? layout.slice(0, 13) : layout;
  for (const [place, { ring, col, row }] of visible.entries()) {
    const kinds = ring === size + 1 ? outer : interior;
    const index = ringPositions[ring]!;
    ringPositions[ring] = index + 1;
    const kind =
      ring === 0
        ? archive
        : ring === 1 || ring === size + 1
          ? kinds[index % kinds.length]!
          : [archive, core, mine, altar][index % 4]!;
    const beast = rules.beasts[kind]!;
    const entityId = BigInt(800 + place);
    const held = entityId === siteId(HELD_SITE);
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
            category: beast.bow ? "Archer" : "Knight",
            count: beast.count,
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
  const knowledge = store.require("RealmKnowledge", { game_id: 1, structure_id: army.owner });
  let learned = knowledge.learned;
  while (researchTier(learned, nativeResearchConstants.ROW_LORE) < nativeResearchConstants.LORE_SPIRES)
    learned = learnResearch(learned, nativeResearchConstants.ROW_LORE);
  facts.push({
    model: "RealmKnowledge",
    key: store.wireKeyOf("RealmKnowledge", knowledge)!,
    value: wire({ ...knowledge, learned }),
  });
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

export const siteId = (key: (typeof deepSites)[number]["key"]): bigint =>
  BigInt(800 + deepSites.find((site) => site.key === key)!.id);

const scaled = (amount: number): bigint => BigInt(amount) * RESOURCE_PRECISION_BIGINT;

const seasonOneDeepRules = (): NativeRows["DeepRules"] => {
  const deep = frontierSeasonOnePreset.deep;
  return {
    game_id: 1,
    ring_spacing: deep.ringSpacing,
    growth: deep.growth,
    edge_rings: deep.edgeRings,
    beasts: deepSites.map(({ key }) => ({ count: scaled(deep.beasts[key].count), bow: deep.beasts[key].bow })),
    loss_per_tick: scaled(deep.lossPerTick),
    core_per_tick: scaled(deep.corePerTick),
    mine_per_tick: scaled(deep.minePerTick),
    building_pay: deep.buildingPay,
    altar_threshold: deep.altarThreshold,
  };
};
