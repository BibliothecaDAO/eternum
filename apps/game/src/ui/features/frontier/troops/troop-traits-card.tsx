import "./troop-traits-card.css";

import { Icon } from "@/ui/design-system/icon";
import { words, type TroopFigures } from "@/ui/design-system/kit/words";
import { sharedWords, type BuildingType, type TroopType } from "@bibliothecadao/types";

import { troopTraits } from "../deploy/troop-figures";
import { combatMarkOf } from "../sites/combat-mark";
import { FRONTIER_STORES, storeMadeBy } from "../stores";

const TROOP_STORES = Object.values(FRONTIER_STORES).filter(
  (store): store is Extract<(typeof FRONTIER_STORES)[keyof typeof FRONTIER_STORES], { troop: TroopType }> =>
    "troop" in store,
);

export const buildingForTroop = (category: TroopType): BuildingType => {
  const entry = TROOP_STORES.find((store) => store.troop === category);
  if (!entry) throw new Error(`No Frontier building trains troop ${category}`);
  return entry.made.category;
};

export const troopForBuilding = (category: BuildingType): TroopType | undefined => {
  const kind = storeMadeBy(category);
  if (!kind) return undefined;
  const store = FRONTIER_STORES[kind];
  return "troop" in store ? store.troop : undefined;
};

export const TroopTraitCard = ({ category, figures }: { category: TroopType; figures: TroopFigures }) => {
  const traits = troopTraits(category);
  const mark = combatMarkOf(category);
  const name = sharedWords.frontierTroopNames[category].other;
  const lines = words.troopTrait.lines(traits, figures);
  return (
    <div data-troop-trait-card={category} className="troop-trait-card">
      <div className="troop-trait-card__head">
        <Icon name={mark.icon} size={16} />
        <span>{`${name} · ${mark.label}`}</span>
      </div>
      <div className="troop-trait-card__lines">
        {lines.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </div>
    </div>
  );
};
