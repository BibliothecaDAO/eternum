// Rehearsal values become immutable admin presets, never contract constants.
export function buildMysteryChestPreset() {
  const weights = [
    [2000, 2000, 2000, 1500, 1000, 250, 250],
    [2500, 2200, 1800, 1000, 500, 500, 500],
    [3000, 2000, 1200, 600, 200, 1250, 1250],
    [3000, 1800, 800, 300, 100, 1800, 1800],
    [2500, 1500, 700, 200, 100, 2500, 2500],
  ];
  return {
    bands: weights.map((row, band) => {
      const [common, uncommon, rare, epic, legendary, sword, shield] = scaledToWhole(row);
      return {
        metadata: 0x301 + band,
        odds: { common, uncommon, rare, epic, legendary, lords: 0, sword, shield },
        lords_shares: 0,
      };
    }),
    // One test item per rarity; the production inventory needs its own metadata and rarity assignment.
    items: [[0x1011401], [0x3021101], [0x4030f01], [0x4040d01], [0x207050c01]],
  };
}

function scaledToWhole(row) {
  const total = row.reduce((sum, weight) => sum + weight, 0);
  const scaled = row.map((weight) => Math.floor((weight * 10000) / total));
  const order = row
    .map((weight, index) => ({ index, fraction: (weight * 10000) % total }))
    .sort((left, right) => right.fraction - left.fraction || left.index - right.index);
  const remainder = 10000 - scaled.reduce((sum, weight) => sum + weight, 0);
  for (let index = 0; index < remainder; index++) scaled[order[index].index]++;
  return scaled;
}

export function buildCreditChestPreset() {
  const mystery = buildMysteryChestPreset();
  const odds = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, lords: 0, sword: 5000, shield: 5000 };
  return {
    bands: mystery.bands.map((band) => ({ metadata: band.metadata, odds, lords_shares: 0 })),
    items: mystery.items,
  };
}

export const chestPresets = { mystery: buildMysteryChestPreset, credits: buildCreditChestPreset };

const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"];
/** The cosmetic items some band can award: only these need collection metadata. */
export function awardableCosmetics(preset) {
  return preset.items.flatMap((items, rarity) =>
    preset.bands.some((band) => band.odds[RARITIES[rarity]] > 0) ? items : [],
  );
}
