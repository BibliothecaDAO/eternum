import type { Resources } from "../types";
import { relicEffect } from "./relics";
import { ResourcesIds } from "./resource-ids";

export const STABLE_GOODS: readonly ResourcesIds[] = [ResourcesIds.Labor, ResourcesIds.Wheat];

export const STEALABLE_RESOURCES = [
  ResourcesIds.Lords,
  ResourcesIds.Donkey,
  ResourcesIds.AncientFragment,
  // T3 Troops
  ResourcesIds.PaladinT3,
  ResourcesIds.ArcherT3,
  ResourcesIds.KnightT3,

  ResourcesIds.Dragonhide,
  ResourcesIds.Mithral,
  ResourcesIds.Adamantine,
  ResourcesIds.AlchemicalSilver,
  ResourcesIds.TwilightQuartz,
  ResourcesIds.TrueIce,

  // T2 Troops
  ResourcesIds.PaladinT2,
  ResourcesIds.ArcherT2,
  ResourcesIds.KnightT2,

  ResourcesIds.EtherealSilica,
  ResourcesIds.Ignium,
  ResourcesIds.DeepCrystal,
  ResourcesIds.Ruby,
  ResourcesIds.Sapphire,
  ResourcesIds.Diamonds,

  // T1 Troops
  ResourcesIds.Paladin,
  ResourcesIds.Archer,
  ResourcesIds.Knight,

  ResourcesIds.Hartwood,
  ResourcesIds.Gold,
  ResourcesIds.ColdIron,
  ResourcesIds.Ironwood,
  ResourcesIds.Silver,
  ResourcesIds.Obsidian,
  ResourcesIds.Copper,
  // labor
  ResourcesIds.Labor,

  ResourcesIds.Coal,
  ResourcesIds.Stone,
  ResourcesIds.Wood,

  // food
  ResourcesIds.Fish,
  ResourcesIds.Wheat,
];

export const resources: Array<Resources> = [
  {
    value: 3941,
    colour: "#e0e0e0",
    id: ResourcesIds.Stone,
    description: "Stone masonry is a culture bending the bones of the earth itself to their own purpose.",
    ticker: "$STONE",
  },
  {
    value: 3833,
    colour: "#757575",
    id: ResourcesIds.Coal,
    description:
      "Coal is the only answer when fire is not enough to stave off the gnawing, winter cold or the ravenous demands of iron forges.",
    ticker: "$COAL",
  },
  {
    value: 5015,
    colour: "#78350f",
    id: ResourcesIds.Wood,
    description: "Wood is the backbone of civilization. Fire, industry, and shelter spawned from its sinew and sap.",
    ticker: "$WOOD",
  },
  {
    value: 2643,
    colour: "#f59e0b",
    id: ResourcesIds.Copper,
    description:
      "The malleability of copper is a strength. A copper axe will crush a skull as easily as a copper pot sizzles an egg.",
    ticker: "$COPPER",
  },
  {
    value: 1179,
    colour: "#b91c1c",
    id: ResourcesIds.Ironwood,
    description:
      "Metallic minerals drawn from the ironwood's deep delving roots are the source of its legendary hardness and appearance.",
    ticker: "$IRNWD",
  },
  {
    value: 2216,
    colour: "#000000",
    id: ResourcesIds.Obsidian,
    description:
      "Hard and brittle, obsidian can be honed to a razors edge nanometers wide, parting armor on an atomic level. The preferred material of assassins and cheap jewelers.",
    ticker: "$OBS",
  },
  {
    value: 914,
    colour: "#fcd34d",
    id: ResourcesIds.Gold,
    description: "Ripped from its million-year geological womb within the earth to be hoarded in mortal coffers.",
    ticker: "$GOLD",
  },
  {
    value: 1741,
    colour: "#eeeeee",
    id: ResourcesIds.Silver,
    description: "The luster and rarity of silver draws out the basest instinct of laymen and nobility alike. Greed.",
    ticker: "$SILVER",
  },
  {
    value: 37,
    colour: "#60a5fa",
    id: ResourcesIds.Mithral,
    description:
      "This otherworldly metal has the strength of adamantine but is lighter than air. The pieces are held in place by strange gravitational core. Those who spend much time with it slowly succumb to neurotic delusions of a rapturous, divine apocalypse.",
    ticker: "$MITHRL",
  },
  {
    value: 93,
    colour: "#bdbdbd",
    id: ResourcesIds.AlchemicalSilver,
    description:
      "Alchemical Silver is found pooled beneath battlegrounds from a forgotten, lost era. It can retain an almost unlimited amount of potential energy, making it the perfect catalyst for those delving into the mysteries of the universe.",
    ticker: "$ALCHMY",
  },
  {
    value: 957,
    colour: "#fca5a5",
    id: ResourcesIds.ColdIron,
    description:
      "Something has infected this metallic ore with a cruel chill and an extraordinary thirst for the warmth of living things.",
    ticker: "$CLDIRN",
  },
  {
    value: 239,
    colour: "#93c5fd",
    id: ResourcesIds.DeepCrystal,
    description:
      "Deep crystal was imprisoned from the mortal world by a timeless geode, the source of these formations have confounded scholars for centuries. Strange vibrations can be felt when held.",
    ticker: "$CRYSTL",
  },
  {
    value: 239,
    colour: "#dc2626",
    id: ResourcesIds.Ruby,
    description:
      "Rubies are the chimeric fusion of metal alloys and oxygen. This hybrid of metal and minerals is often scarcer than the lives of those who seek it.",
    ticker: "$RUBY",
  },
  {
    value: 300,
    colour: "#ccbcfb",
    id: ResourcesIds.Diamonds,
    description:
      "Diamonds carry the hardness of obsidian, the strength of cold iron, and the preciousness of gold. Blood is easily spilled in its name.",
    ticker: "$DMND",
  },
  {
    value: 594,
    colour: "#fca5a5",
    id: ResourcesIds.Hartwood,
    description:
      "Revered by the Orders of Cunning, hartwood is only cut in dire circumstance. It bleeds like any mortal and some claim to hear voices from its sap long after being tapped from the trunk.",
    ticker: "$HRTWD",
  },
  {
    value: 172,
    colour: "#ef4444",
    id: ResourcesIds.Ignium,
    description:
      "Some horrible power has irrevocably scarred this ignium stone with an infernal radiation that evaporates water and skin alike.",
    ticker: "$IGNIUM",
  },
  {
    value: 111,
    colour: "#6d28d9",
    id: ResourcesIds.TwilightQuartz,
    description:
      "Fortunately, this gemstone grows deep within the earth, far away from the soft flesh of mortal kind. Its elegance hides a tendency to rapidly engulf organic matter it encounters in a matter of hours.",
    ticker: "$QUARTZ",
  },
  {
    value: 139,
    colour: "#ffffff",
    id: ResourcesIds.TrueIce,
    description:
      "True ice does not melt, it is carved like living stone from frozen abyssal caverns far beneath the earth. Many a careless mason has lost their life when placing this near Ignium.",
    ticker: "$TRUICE",
  },
  {
    value: 55,
    colour: "#1e3a8a",
    id: ResourcesIds.Adamantine,
    description:
      "Adamantine forms around ontological anomalies like the immune response of a planetary entity. It contains the supernatural strength to contain such terrors from spreading. Woe to those who shortsightedly take it from its original purpose.",
    ticker: "$ADMT",
  },
  {
    value: 247,
    colour: "#3b82f6",
    id: ResourcesIds.Sapphire,
    description:
      "Sapphires are given birth from titanic forces that crush and grind for thousands of years in a hellscape of heat and pressure. The result is a gemstone accustomed to both pain and beauty.",
    ticker: "$SPHR",
  },
  {
    value: 162,
    colour: "#10b981",
    id: ResourcesIds.EtherealSilica,
    description:
      "Ethereal silica is a glass that funnels and bends light in ways that deviate from known physics. Those exposed for long periods of time experience an all- consuming lethargic bliss.",
    ticker: "$SILICA",
  },
  {
    value: 22,
    colour: "#ec4899",
    id: ResourcesIds.Dragonhide,
    description:
      "Dragons are the hidden guardians of our reality. No mortal can witness their work, lest they be purged by dragonfire. If you find one of these scales, flee. Only death can be found in their presence or by the forces they fight in secret.",
    ticker: "$DRGNHD",
  },
  {
    value: 23,
    colour: "#ec4899",
    id: ResourcesIds.Labor,
    description: "Labor",
    ticker: "$LABOR",
  },
  {
    value: 29,
    colour: "#ec4899",
    id: ResourcesIds.AncientFragment,
    description: "Fragments are a rare and powerful resource that can be used to create powerful items.",
    ticker: "$FRAGMENT",
  },
  {
    value: 249,
    colour: "#ec4899",
    id: ResourcesIds.Donkey,
    description: "Donkey.",
    ticker: "$DONKEY",
  },
  {
    value: 250,
    colour: "#ec4899",
    id: ResourcesIds.Knight,
    description: "Knight Tier 1",
    ticker: "$KNIGHT1",
  },
  {
    value: 251,
    colour: "#ec4899",
    id: ResourcesIds.KnightT2,
    description: "Knight Tier 2",
    ticker: "$KNIGHT2",
  },
  {
    value: 252,
    colour: "#ec4899",
    id: ResourcesIds.KnightT3,
    description: "Knight Tier 3",
    ticker: "$KNIGHT3",
  },
  {
    value: 253,
    colour: "#ec4899",
    id: ResourcesIds.Archer,
    description: "Archer Tier 1",
    ticker: "$ARCH1",
  },
  {
    value: 254,
    colour: "#ec4899",
    id: ResourcesIds.ArcherT2,
    description: "Archer Tier 2",
    ticker: "$ARCH2",
  },
  {
    value: 255,
    colour: "#ec4899",
    id: ResourcesIds.ArcherT3,
    description: "Archer Tier 3",
    ticker: "$ARCH3",
  },
  {
    value: 256,
    colour: "#ec4899",
    id: ResourcesIds.Paladin,
    description: "Paladin Tier 1",
    ticker: "$PLDN1",
  },
  {
    value: 257,
    colour: "#ec4899",
    id: ResourcesIds.PaladinT2,
    description: "Paladin Tier 2",
    ticker: "$PLDN2",
  },
  {
    value: 258,
    colour: "#ec4899",
    id: ResourcesIds.PaladinT3,
    description: "Paladin Tier 3",
    ticker: "$PLDN3",
  },
  {
    value: 259,
    colour: "#F5DEB3",
    id: ResourcesIds.Wheat,
    description: "Wheat.",
    ticker: "$WHEAT",
  },
  {
    value: 260,
    colour: "#87CEEB",
    id: ResourcesIds.Fish,
    description: "Fish.",
    ticker: "$FISH",
  },
  {
    value: 261,
    colour: "#ec4899",
    id: ResourcesIds.Lords,
    description: "Lords.",
    ticker: "$LORDS",
  },

  {
    value: 38,
    colour: "#ec4899",
    id: ResourcesIds.Essence,
    description: "Essence.",
    ticker: "$ESSENCE",
  },
  {
    value: 57,
    colour: "#8b5cf6",
    id: ResourcesIds.Research,
    description: "Research powers relic crafting in Artificer systems.",
    ticker: "$RCH",
  },

  {
    value: 58,
    colour: "#f7931a",
    id: ResourcesIds.SAT,
    description: "Mining rewards delivered to your nearest owned realm or village.",
    ticker: "$SAT",
  },

  // Relics - Army Enhancement Items
  {
    value: 39,
    colour: "#4ade80",
    id: ResourcesIds.StaminaRelic1,
    description: `${relicEffect(ResourcesIds.StaminaRelic1)}.`,
    ticker: "$STAM1",
  },
  {
    value: 40,
    colour: "#22c55e",
    id: ResourcesIds.StaminaRelic2,
    description: `${relicEffect(ResourcesIds.StaminaRelic2)}.`,
    ticker: "$STAM2",
  },
  {
    value: 41,
    colour: "#f87171",
    id: ResourcesIds.DamageRelic1,
    description: `${relicEffect(ResourcesIds.DamageRelic1)}.`,
    ticker: "$DMG1",
  },
  {
    value: 42,
    colour: "#ef4444",
    id: ResourcesIds.DamageRelic2,
    description: `${relicEffect(ResourcesIds.DamageRelic2)}.`,
    ticker: "$DMG2",
  },
  {
    value: 43,
    colour: "#60a5fa",
    id: ResourcesIds.DamageReductionRelic1,
    description: `${relicEffect(ResourcesIds.DamageReductionRelic1)}.`,
    ticker: "$DEF1",
  },
  {
    value: 44,
    colour: "#3b82f6",
    id: ResourcesIds.DamageReductionRelic2,
    description: `${relicEffect(ResourcesIds.DamageReductionRelic2)}.`,
    ticker: "$DEF2",
  },
  {
    value: 45,
    colour: "#a78bfa",
    id: ResourcesIds.ExplorationRelic1,
    description: `${relicEffect(ResourcesIds.ExplorationRelic1)}.`,
    ticker: "$EXP1",
  },
  {
    value: 46,
    colour: "#8b5cf6",
    id: ResourcesIds.ExplorationRelic2,
    description: `${relicEffect(ResourcesIds.ExplorationRelic2)}.`,
    ticker: "$EXP2",
  },
  {
    value: 47,
    colour: "#fbbf24",
    id: ResourcesIds.ExplorationRewardRelic1,
    description: `${relicEffect(ResourcesIds.ExplorationRewardRelic1)}.`,
    ticker: "$EXPR1",
  },
  {
    value: 48,
    colour: "#f59e0b",
    id: ResourcesIds.ExplorationRewardRelic2,
    description: `${relicEffect(ResourcesIds.ExplorationRewardRelic2)}.`,
    ticker: "$EXPR2",
  },

  // Relics - Structure Enhancement Items
  {
    value: 49,
    colour: "#94a3b8",
    id: ResourcesIds.StructureDamageReductionRelic1,
    description: `${relicEffect(ResourcesIds.StructureDamageReductionRelic1)}.`,
    ticker: "$SDEF1",
  },
  {
    value: 50,
    colour: "#64748b",
    id: ResourcesIds.StructureDamageReductionRelic2,
    description: `${relicEffect(ResourcesIds.StructureDamageReductionRelic2)}.`,
    ticker: "$SDEF2",
  },
  {
    value: 51,
    colour: "#10b981",
    id: ResourcesIds.ProductionRelic1,
    description: `${relicEffect(ResourcesIds.ProductionRelic1)}.`,
    ticker: "$PROD1",
  },
  {
    value: 52,
    colour: "#059669",
    id: ResourcesIds.ProductionRelic2,
    description: `${relicEffect(ResourcesIds.ProductionRelic2)}.`,
    ticker: "$PROD2",
  },
  {
    value: 53,
    colour: "#f472b6",
    id: ResourcesIds.LaborProductionRelic1,
    description: `${relicEffect(ResourcesIds.LaborProductionRelic1)}.`,
    ticker: "$LAB1",
  },
  {
    value: 54,
    colour: "#ec4899",
    id: ResourcesIds.LaborProductionRelic2,
    description: `${relicEffect(ResourcesIds.LaborProductionRelic2)}.`,
    ticker: "$LAB2",
  },
  {
    value: 55,
    colour: "#fb923c",
    id: ResourcesIds.TroopProductionRelic1,
    description: `${relicEffect(ResourcesIds.TroopProductionRelic1)}.`,
    ticker: "$TROOP1",
  },
  {
    value: 56,
    colour: "#ea580c",
    id: ResourcesIds.TroopProductionRelic2,
    description: `${relicEffect(ResourcesIds.TroopProductionRelic2)}.`,
    ticker: "$TROOP2",
  },
];

export const RESOURCE_RARITY: { [key in ResourcesIds]?: number } = {
  [ResourcesIds.Wood]: 1.0,
  [ResourcesIds.Stone]: 1.27,
  [ResourcesIds.Coal]: 1.31,
  [ResourcesIds.Copper]: 1.9,
  [ResourcesIds.Obsidian]: 2.26,
  [ResourcesIds.Silver]: 2.88,
  [ResourcesIds.Ironwood]: 4.25,
  [ResourcesIds.ColdIron]: 5.24,
  [ResourcesIds.Gold]: 5.49,
  [ResourcesIds.Hartwood]: 8.44,
  [ResourcesIds.Diamonds]: 16.72,
  [ResourcesIds.Sapphire]: 20.3,
  [ResourcesIds.Ruby]: 20.98,
  [ResourcesIds.DeepCrystal]: 20.99,
  [ResourcesIds.Ignium]: 29.15,
  [ResourcesIds.EtherealSilica]: 30.95,
  [ResourcesIds.TrueIce]: 36.06,
  [ResourcesIds.TwilightQuartz]: 45.18,
  [ResourcesIds.AlchemicalSilver]: 53.92,
  [ResourcesIds.Adamantine]: 91.2,
  [ResourcesIds.Mithral]: 135.53,
  [ResourcesIds.Dragonhide]: 217.92,
  [ResourcesIds.AncientFragment]: 20.98,
  [ResourcesIds.Donkey]: 1,
  [ResourcesIds.Knight]: 1,
  [ResourcesIds.Archer]: 1,
  [ResourcesIds.Paladin]: 1,
  [ResourcesIds.Lords]: 1,
  [ResourcesIds.Wheat]: 1,
  [ResourcesIds.Fish]: 1,
  [ResourcesIds.Research]: 1,
};

export const getResourceTiers = () => BLITZ_RESOURCE_TIERS;
export type ResourceTier = keyof typeof BLITZ_RESOURCE_TIERS;

const BLITZ_RESOURCE_TIERS = {
  lords: [ResourcesIds.Lords, ResourcesIds.SAT],
  relics: [
    // Army Enhancement Relics
    ResourcesIds.StaminaRelic1,
    ResourcesIds.StaminaRelic2,
    ResourcesIds.DamageRelic1,
    ResourcesIds.DamageRelic2,
    ResourcesIds.DamageReductionRelic1,
    ResourcesIds.DamageReductionRelic2,
    ResourcesIds.ExplorationRelic1,
    ResourcesIds.ExplorationRelic2,
    ResourcesIds.ExplorationRewardRelic1,
    ResourcesIds.ExplorationRewardRelic2,
    // Structure Enhancement Relics
    ResourcesIds.StructureDamageReductionRelic1,
    ResourcesIds.StructureDamageReductionRelic2,
    ResourcesIds.ProductionRelic1,
    ResourcesIds.ProductionRelic2,
    ResourcesIds.LaborProductionRelic1,
    ResourcesIds.LaborProductionRelic2,
    ResourcesIds.TroopProductionRelic1,
    ResourcesIds.TroopProductionRelic2,
  ],
  essence: [ResourcesIds.Essence],
  labor: [ResourcesIds.Labor],
  military: [
    ResourcesIds.Knight,
    ResourcesIds.KnightT2,
    ResourcesIds.KnightT3,
    ResourcesIds.Archer,
    ResourcesIds.ArcherT2,
    ResourcesIds.ArcherT3,
    ResourcesIds.Paladin,
    ResourcesIds.PaladinT2,
    ResourcesIds.PaladinT3,
  ],
  transport: [ResourcesIds.Donkey],
  food: [ResourcesIds.Wheat, ResourcesIds.Fish],
  materials: [
    ResourcesIds.Wood,
    ResourcesIds.Coal,
    ResourcesIds.Copper,
    ResourcesIds.Ironwood,
    ResourcesIds.ColdIron,
    ResourcesIds.Gold,
    ResourcesIds.Hartwood,
    ResourcesIds.Adamantine,
    ResourcesIds.Mithral,
    ResourcesIds.Dragonhide,
  ],
};
