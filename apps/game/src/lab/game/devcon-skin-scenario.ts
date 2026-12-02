import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";

import { type LabScenario, wire } from "@/testing/frontier/facts";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";

const HOME = { game_id: 1, entity_id: 7 };

export const devconSkinScenario = (): LabScenario => devGameKingdomWearing(REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN);

export const goldenDevconSkinScenario = (): LabScenario =>
  devGameKingdomWearing(REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN);

const devGameKingdomWearing = (family: number): LabScenario => {
  const scenario = paintedBuildingsScenario();
  const registry = scenario.store.require("GameRegistry", { game_id: HOME.game_id });
  scenario.store.applyFacts([
    {
      model: "GameRegistry",
      key: scenario.store.wireKeyOf("GameRegistry", { game_id: HOME.game_id })!,
      value: wire({ ...registry, dev_mode_on: true }),
    },
    { model: "RealmSkin", key: "0x5c10", value: wire({ ...HOME, family }) },
  ]);
  return scenario;
};
