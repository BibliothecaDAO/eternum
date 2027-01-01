import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { VEIL_BOSSES } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { VEIL_BOSS_KINDS, veilBossOfDay } from "./veil-boss";

const VEIL_BOSS_SOURCE = new URL("../../../../contracts/l3/world-native/src/veil_boss.cairo", import.meta.url);
const RECORDED_KINDS = new URL(
  "../../../../contracts/l3/world-native/tests/fixtures/veil-boss-kinds.txt",
  import.meta.url,
);
const contractFile = (file: URL) => readFileSync(fileURLToPath(file), "utf8");

describe("the Veil boss of a day", () => {
  it("lists the bosses in the contract's order, each by its name", () => {
    const declared = contractFile(VEIL_BOSS_SOURCE).match(/pub enum VeilBossKind \{([^}]*)\}/)![1]!;
    expect(VEIL_BOSS_KINDS).toEqual(declared.match(/\w+/g));
    expect(VEIL_BOSS_KINDS).toHaveLength(6);
    expect(VEIL_BOSS_KINDS.map((kind) => VEIL_BOSSES[kind].name)).toEqual(VEIL_BOSS_KINDS);
  });

  it("gives every Veil guard the contract's troop type", () => {
    const body = contractFile(VEIL_BOSS_SOURCE).split("pub fn troop_of(")[1]!.split("}")[0]!;
    const troops = new Map<string, string>();
    for (const [, kinds, troop] of body.matchAll(/([^,]+)=> TroopType::(\w+)/g)) {
      for (const [, kind] of kinds!.matchAll(/VeilBossKind::(\w+)/g)) troops.set(kind!, troop!);
    }
    for (const kind of VEIL_BOSS_KINDS) expect(troops.get(kind)).toBe(VEIL_BOSSES[kind].troop);
  });

  it("meets each of the six once in every six days", () => {
    for (const region of [1, 2, 40])
      for (const cycle of [0, 1]) {
        const met = VEIL_BOSS_KINDS.map((_, day) => veilBossOfDay(93n, region, cycle * 6 + day));
        expect(new Set(met)).toEqual(new Set(VEIL_BOSS_KINDS));
      }
  });

  it("names the contract's boss for every recorded realm and day", () => {
    const recorded = contractFile(RECORDED_KINDS).trim().split("\n");
    const DAYS = 12;
    const realms = recorded.length / (DAYS + 2);
    expect(realms).toBe(4);
    for (let at = 0; at < recorded.length; at += DAYS + 2) {
      const [seed, region, ...kinds] = recorded.slice(at, at + DAYS + 2);
      expect(kinds.map((_, day) => veilBossOfDay(BigInt(seed!), Number(region), day))).toEqual(
        kinds.map((kind) => VEIL_BOSS_KINDS[Number(kind)]),
      );
    }
  });
});
