import { shortString } from "starknet";
import { poseidonOf } from "./hashing";

export const VEIL_BOSS_KINDS = ["Hydra", "Wyvern", "Ammit", "Kappa", "Kitsune", "Basilisk"] as const;
export type VeilBossKind = (typeof VEIL_BOSS_KINDS)[number];

const VEIL_BOSS_DRAW = BigInt(shortString.encodeShortString("veil boss"));
const KIND_ORDERS = 720n;

export const veilBossOrder = (seed: bigint, regionId: number): VeilBossKind[] => {
  let order = Number(BigInt(poseidonOf([seed, VEIL_BOSS_DRAW, BigInt(regionId)])) % KIND_ORDERS);
  const left: VeilBossKind[] = [...VEIL_BOSS_KINDS];
  return VEIL_BOSS_KINDS.map(() => {
    const pick = order % left.length;
    order = Math.floor(order / left.length);
    return left.splice(pick, 1)[0]!;
  });
};

export const veilBossOfDay = (seed: bigint, regionId: number, day: number): VeilBossKind =>
  veilBossOrder(seed, regionId)[day % VEIL_BOSS_KINDS.length]!;
