// @generated from the site reward formula in Cairo. Run scripts/generate-site-previews.mjs.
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
