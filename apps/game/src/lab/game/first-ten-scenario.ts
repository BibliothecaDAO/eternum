import { readDailyQuest } from "@bibliothecadao/eternum";
import { type NativeFactStore, nativeQuestConstants } from "@bibliothecadao/eternum/game-client";
import {
  BiomeType,
  getNeighborHexes,
  type HexPosition,
  RESOURCE_PRECISION_BIGINT,
  TroopType,
} from "@bibliothecadao/types";

import { type LabCommand, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import { spireLoreFact } from "@/ui/features/frontier/research/research-fixture";
import { foundSpire } from "@/ui/features/frontier/spire-fixture";
import { siteAt } from "./after-battle-scenario";
import { firstWinScenario, NO_STAMINA } from "./first-win-scenario";
import { collectTheQuest, openTheQuest, seedDrawing } from "./quest-scenario";
import { enterDepth, revealedTile, spireTile } from "./spire-scenario";
import { bossOfTheDay } from "./supply-post-scenario";

const BOSS = 712;
const NEW_BOSS_POINTS = 10;
const NEW_BOSS_TROOPS = 10_000n * RESOURCE_PRECISION_BIGINT;
const SURFACE_SPIRE = 900;

export const firstTenScenario = (): LabScenario => {
  const firstWin = firstWinScenario(1);
  openTheQuest(firstWin.store, seedDrawing(nativeQuestConstants.MAP));
  const answers: Record<string, LabScenario["answer"]> = {
    Explore: (command, chain, now) => {
      const revealed = firstWin.answer(command, chain, now);
      return [...(isSpireNext(chain) ? raiseTheSpire(revealed, chain, now) : revealed), ...oneMoreTile(chain, now)];
    },
    ClaimDailyQuest: (command, chain, now) => collectTheQuest(command, chain, now, firstWin.player),
    EnterDepth: (command, chain, now) => {
      const landed = enterDepth(command, chain, now);
      return [...landed, ...aNewBossBeside(chain, whereItLanded(command, landed), now)];
    },
  };
  return {
    ...firstWin,
    answer: (command, chain, now) => (answers[command.kind] ?? firstWin.answer)(command, chain, now),
  };
};

const isSpireNext = (chain: NativeFactStore): boolean =>
  chain.get("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) })?.clear != null &&
  [...chain.rows("ExpeditionSpire")].length === 0;

const raiseTheSpire = (revealed: LabFact[], chain: NativeFactStore, now: number): LabFact[] => {
  const { col, row } = revealed[0]!.value as HexPosition;
  const lore = spireLoreFact();
  return [
    ...revealed.filter(({ model }) => model !== "TileOccupancy"),
    { ...lore, key: chain.wireKeyOf("RealmResearch", lore.value as never) ?? lore.key },
    spireTile("0xef0", { col, row }, SURFACE_SPIRE),
    foundSpire(chain, 0, { col, row }, now),
  ];
};

const oneMoreTile = (chain: NativeFactStore, now: number): LabFact[] => {
  const { day, reading } = readDailyQuest(chain, 1, 7, now)!;
  const held = chain.get("QuestProgress", { game_id: 1, home: 7n, day });
  if (held?.completed_level) return [];
  const progress = Number(held?.progress ?? 0) + 1;
  const completed_level = progress >= reading.known!.target ? 1 : 0;
  return [
    {
      model: "QuestProgress",
      key: "0xa71",
      value: wire({ game_id: 1, home: 7, day, progress, completed_level }),
    },
  ];
};

const whereItLanded = (command: LabCommand, landed: LabFact[]): HexPosition =>
  landed.find(
    ({ model, value }) =>
      model === "TileOccupancy" &&
      value !== null &&
      BigInt((value as { entity_id: string }).entity_id) === BigInt(command.fields.explorer_id!),
  )!.value as HexPosition;

const aNewBossBeside = (chain: NativeFactStore, { col, row }: HexPosition, now: number): LabFact[] => {
  const taken = landingTiles(chain);
  const beside = getNeighborHexes(col, row).find((hex) => !taken.has(`${hex.col},${hex.row}`))!;
  const [army] = chain.rows("ExplorerTroops");
  const guard = { ...army!.troops, category: TroopType.Archer, count: NEW_BOSS_TROOPS, stamina: NO_STAMINA };
  const site = siteAt(chain, { col: beside.col, row: beside.row }, guard, "VeilBoss", NEW_BOSS_TROOPS);
  return [
    revealedTile("0x1ae712", { col: beside.col, row: beside.row }, BiomeType.Underground),
    ...site.map(asTheBoss),
    bossOfTheDay(chain, BOSS, now, false, NEW_BOSS_POINTS),
  ];
};

const landingTiles = (chain: NativeFactStore) =>
  new Set([...chain.rows("TileOccupancy")].map(({ col, row }) => `${col},${row}`));

const asTheBoss = ({ model, key, value }: LabFact): LabFact => ({
  model,
  key: `${key}b`,
  value: { ...(value as object), [model === "Guard" ? "structure_id" : "entity_id"]: String(BOSS) },
});
