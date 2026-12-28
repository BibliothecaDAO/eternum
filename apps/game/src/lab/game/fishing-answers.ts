import type { LabFact } from "@/testing/frontier/facts";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { BuildingType, getHexDistance, type HexPosition } from "@bibliothecadao/types";
import { type Answer, spanOf } from "./actions-scenario";

const ROOMS = [0, 1, 2, 3];
const SPECIES_A_LAKE = 4;
const LAKE_TIERS = 3;
const SIZES = 64;
const SHIMMER = 1024;

const packed = (species: number, size: number, shimmer = false) => species + size * 16 + (shimmer ? SHIMMER : 0);
const inRoom = (fish: number, room: number) => BigInt(fish) << BigInt(room * 16);

export const fullPond = (index: number) =>
  ROOMS.reduce((pond, room) => pond + inRoom(packed(index * SPECIES_A_LAKE + room + 1, room * 15 + index), room), 0n);

export const pondFact = (chain: NativeFactStore, structureId: string, pond: HexPosition, fish: bigint): LabFact => {
  const key = { game_id: 1, structure_id: BigInt(structureId), inner_col: pond.col, inner_row: pond.row };
  return {
    model: "PondFish",
    key: chain.wireKeyOf("PondFish", key) ?? `0x1ad${pond.col}${pond.row}`,
    value: { ...key, structure_id: structureId, fish: String(fish) },
  };
};

const pondOf = (command: Parameters<Answer>[0]) => {
  const [structureId, , col, row, room] = spanOf(command);
  return { structureId: structureId!, pond: { col: Number(col), row: Number(row) }, room: Number(room) };
};

const fishHeld = (chain: NativeFactStore, structureId: bigint, { col, row }: HexPosition): bigint =>
  chain.get("PondFish", { game_id: 1, structure_id: structureId, inner_col: col, inner_row: row })?.fish ?? 0n;

const lineFact = (
  chain: NativeFactStore,
  structureId: bigint,
  line: { caught_at: bigint; fish: number; waiting: boolean; kinds: number },
): LabFact => ({
  model: "FishLine",
  key: chain.wireKeyOf("FishLine", { game_id: 1, entity_id: structureId }) ?? "0x1ada",
  value: { ...line, game_id: 1, entity_id: String(structureId), caught_at: String(line.caught_at) },
});

export const catchFish: Answer = (command, chain, now) => {
  const { structureId, pond } = pondOf(command);
  const line = chain.get("FishLine", { game_id: 1, entity_id: structureId });
  const { wait_seconds } = chain.require("FishRules", { game_id: 1 });
  if (line && now < Number(line.caught_at) + wait_seconds) throw new Error("the water is still settling");
  const beside = [...chain.inGame("Building", 1)].filter(
    ({ structure_id, category, inner_col, inner_row }) =>
      structure_id === structureId &&
      category === BuildingType.Pond &&
      getHexDistance(pond, { col: inner_col, row: inner_row }) <= 1,
  );
  const species = 1 + (now % (SPECIES_A_LAKE * Math.min(beside.length, LAKE_TIERS)));
  const fish = packed(species, now % SIZES, now % 20 === 0);
  const held = fishHeld(chain, structureId, pond);
  const free = ROOMS.find((room) => ((held >> BigInt(room * 16)) & 0xffffn) === 0n);
  const caught = lineFact(chain, structureId, {
    caught_at: BigInt(now),
    fish,
    waiting: free === undefined,
    kinds: (line?.kinds ?? 0) | (1 << (species - 1)),
  });
  return free === undefined
    ? [caught]
    : [pondFact(chain, String(structureId), pond, held + inRoom(fish, free)), caught];
};

export const keepFish: Answer = (command, chain) => {
  const { structureId, pond, room } = pondOf(command);
  const line = chain.require("FishLine", { game_id: 1, entity_id: structureId });
  if (!line.waiting) throw new Error("no fish waits on the line");
  const others = fishHeld(chain, structureId, pond) & ~(0xffffn << BigInt(room * 16));
  return [
    pondFact(chain, String(structureId), pond, others + inRoom(line.fish, room)),
    lineFact(chain, structureId, { ...line, waiting: false }),
  ];
};
