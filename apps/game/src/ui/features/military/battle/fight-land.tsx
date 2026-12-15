import { configManager } from "@bibliothecadao/eternum";
import { type BiomeType, formatPercent, type Troops, troopName } from "@bibliothecadao/types";
import { cn } from "@/ui/design-system/atoms/lib/utils";
import { words } from "@/ui/design-system/kit/words";

type Army = Pick<Troops, "category" | "tier">;

const ArmyOnLand = ({ army, biome }: { army: Army; biome: BiomeType }) => {
  const bonus = configManager.getBiomeCombatBonus(army.category, biome);
  return (
    <span className="whitespace-nowrap">
      {troopName(army.category, army.tier, configManager.isFrontier())}{" "}
      <b className={cn("tabular-nums", bonus > 1 && "text-hud-good", bonus < 1 && "text-hud-bad")}>
        {formatPercent(bonus - 1, { signed: bonus !== 1 })}
      </b>
    </span>
  );
};

export const FightLand = ({ biome, ours, theirs }: { biome: BiomeType; ours: Army; theirs: Army }) => {
  const land = words.fightLand[biome];
  if (land === null || !configManager.hasBiomeCombatEffects()) return null;
  return (
    <p data-fight-land={biome} className="grid grid-cols-2 gap-x-2 text-center text-hud-label text-hud-cue">
      <span className="col-span-2 text-hud-strong text-hud-ink">{land}</span>
      <ArmyOnLand army={ours} biome={biome} />
      <ArmyOnLand army={theirs} biome={biome} />
    </p>
  );
};
