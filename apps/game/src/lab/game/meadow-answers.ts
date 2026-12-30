import { type LabFact, wire } from "@/testing/frontier/facts";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import type { HexPosition } from "@bibliothecadao/types";
import { type Answer, spanOf } from "./actions-scenario";

const FREED_KINDS = [1, 2, 3, 4, 7, 8, 9, 12, 16];
const HOUSED = 3;
const PETS_A_KIND = 2;
const FIRST_LOOKS = 4;

const petKey = (chain: NativeFactStore, id: bigint): string =>
  chain.wireKeyOf("Pet", { game_id: 1, pet_id: id }) ?? `0x1ae${id.toString(16)}`;

export const freedPets = (chain: NativeFactStore, entityId: string, pasture: HexPosition): LabFact[] => {
  const strengths = chain.require("PetRules", { game_id: 1 }).kind_strengths_bps;
  const kinds = Array.from({ length: PETS_A_KIND }, () => FREED_KINDS).flat();
  return [
    ...kinds.map((kind, index) => ({
      model: "Pet",
      key: petKey(chain, BigInt(index + 1)),
      value: {
        game_id: 1,
        pet_id: String(index + 1),
        home_id: entityId,
        kind,
        looks: String(index % FIRST_LOOKS),
        born_at: String(index + 1),
        first_parent: "0",
        second_parent: "0",
        inner_col: index < HOUSED ? pasture.col : 0,
        inner_row: index < HOUSED ? pasture.row : 0,
        strength_bps: strengths[kind - 1]!,
      },
    })),
    {
      model: "PetsFreed",
      key: chain.wireKeyOf("PetsFreed", { game_id: 1, entity_id: BigInt(entityId) }) ?? "0x1ad9",
      value: {
        game_id: 1,
        entity_id: entityId,
        kinds: String(FREED_KINDS.reduce((freed, kind) => freed | (1 << (kind - 1)), 0)),
        misses: "0",
      },
    },
  ];
};

export const housePet: Answer = (command, chain) => {
  const [, id, home, , col, row] = spanOf(command);
  const pet = chain.require("Pet", { game_id: 1, pet_id: id! });
  const housed = home === 0n;
  const moved = { ...pet, inner_col: housed ? Number(col) : 0, inner_row: housed ? Number(row) : 0 };
  return [{ model: "Pet", key: petKey(chain, id!), value: wire(moved) }];
};
