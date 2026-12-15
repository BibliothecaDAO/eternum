import { configManager, type Land, landOf } from "@bibliothecadao/eternum";
import { type BiomeType, formatPercent, type Troops, troopName } from "@bibliothecadao/types";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { words } from "@/ui/design-system/kit/words";

const landOfFight = (biome: BiomeType): Land | null =>
  configManager.hasBiomeCombatEffects() ? landOf(biome, configManager.getFamily()) : null;

export const FightLandTitle = ({ biome }: { biome: BiomeType }) => {
  const land = landOfFight(biome);
  return (
    land && (
      <p data-fight-land={biome} className="text-center font-display text-hud-display text-hud-ink">
        {words.land[land].fight}
      </p>
    )
  );
};

export const ArmyOnLand = ({ army, biome }: { army: Pick<Troops, "category" | "tier">; biome: BiomeType }) => {
  if (!landOfFight(biome)) return null;
  const bonus = configManager.getBiomeCombatBonus(army.category, biome);
  return (
    <span data-army-on-land className="flex flex-col items-start whitespace-nowrap text-hud-label text-hud-ink">
      {troopName(army.category, army.tier, configManager.isFrontier())}
      <b
        className={cn(
          "tabular-nums",
          bonus > 1 && "text-hud-hero text-hud-good",
          bonus < 1 && "text-hud-hero text-hud-bad",
          bonus === 1 && "text-hud-display text-hud-muted",
        )}
      >
        {formatPercent(bonus - 1, { signed: bonus !== 1 })}
      </b>
    </span>
  );
};
