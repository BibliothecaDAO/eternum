import { words } from "@/ui/design-system/kit/words";
import { biomeDisplayName } from "@/ui/utils/biome-name";
import { configManager, landOf } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { BiomeSummaryCard } from "./unoccupied-tile-quadrants";
import { nativeFamilyConstants } from "../../../../../../../../contracts/l3/world-native/schema/balance.gen";

const BLITZ = nativeFamilyConstants.BLITZ;

const panelOf = (landChangesFights: boolean) => {
  vi.spyOn(configManager, "hasBiomeCombatEffects").mockReturnValue(landChangesFights);
  vi.spyOn(configManager, "getBiomeCombatBonus").mockReturnValue(1);
  vi.spyOn(configManager, "getFamily").mockReturnValue(BLITZ);
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<BiomeSummaryCard biome={BiomeType.TemperateDesert} />));
  const text = host.textContent ?? "";
  act(() => root.unmount());
  return text;
};

afterEach(() => vi.restoreAllMocks());

const landName = words.land[landOf(BiomeType.TemperateDesert, BLITZ)!].name;
const biomeName = biomeDisplayName(BiomeType.TemperateDesert);

it("names the land as the fight card does, then its biome, where land changes a fight", () => {
  expect(panelOf(true)).toContain(`${landName}${biomeName}`);
});

it("names the biome alone where land changes no fight", () => {
  const panel = panelOf(false);
  expect(panel).toContain(biomeName);
  expect(panel).not.toContain(landName);
});

it("gives every land a fight shares one name of its own", () => {
  const lands = new Set(Object.values(BiomeType).map((biome) => landOf(biome, BLITZ)));
  lands.delete(null);
  const names = [...lands].map((land) => words.land[land!].name);
  expect(new Set(names).size).toBe(lands.size);
});
