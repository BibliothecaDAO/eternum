import { RESOURCE_PRECISION_BIGINT } from "./utils";

export type GloryTier = "bronze" | "silver" | "gold" | "violet" | "legend";

const GLORY_TIERS = {
  bronze: { name: "Bronze", glory: 1_000n },
  silver: { name: "Silver", glory: 5_000n },
  gold: { name: "Gold", glory: 20_000n },
  violet: { name: "Violet", glory: 50_000n },
  legend: { name: "Legend", glory: 150_000n },
} as const satisfies Record<GloryTier, { name: string; glory: bigint }>;

export const gloryTiers = Object.entries(GLORY_TIERS).map(([id, tier]) => ({ id: id as GloryTier, ...tier }));

export const gloryTierName = (tier: GloryTier): string => GLORY_TIERS[tier].name;

export const gloryTierOf = (eternalGlory: bigint | string | undefined): GloryTier | undefined => {
  if (eternalGlory === undefined) return undefined;
  const won = BigInt(eternalGlory);
  return gloryTiers.filter(({ glory }) => won >= glory * RESOURCE_PRECISION_BIGINT).at(-1)?.id;
};
