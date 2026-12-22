// @generated from the site reward and ruin guard formulas in Cairo. Run scripts/generate-site-previews.mjs.
export const RELICS_PER_LAYER = 3;

export function previewRuinGuardBounds(rank: number, depth: number): [number, number] {
  const place = rank - 1 - depth;
  const base = [1000, 1500, 2500][place];
  if (base === undefined || place < 0) throw new Error("Relic outside its layer");
  const strength = base * 2 ** depth;
  const spread = (strength * 10) / 100;
  return [strength - spread, strength + spread];
}

export function previewSiteReward(
  category: number,
  initialGuardCount: bigint,
  band: boolean,
  payPercent: number,
): { resourceType: number; amount: bigint } | null {
  if (band || payPercent === 0) return null;
  const amount = (initialGuardCount * BigInt(payPercent)) / 100n;
  if (category === 7) return { resourceType: 23, amount };
  if (category === 11) return { resourceType: 35, amount };
  if (category === 9) return { resourceType: 38, amount };
  return null;
}
