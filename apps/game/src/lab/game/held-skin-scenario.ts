import { type DrawnRealmSkin, REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import type { GameSyncFact } from "@bibliothecadao/eternum/game-sync";

import { type LabScenario, wire, wireKey } from "@/testing/frontier/facts";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";
import { NEIGHBOUR, visitScenario } from "./visit-scenario";

const HOME = { game_id: 1, entity_id: 7 };

export const devconSkinScenario = (): LabScenario => kingdomHoldingAndWearing(REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN);

export const goldenDevconSkinScenario = (): LabScenario =>
  kingdomHoldingAndWearing(REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN);

export const starknetSkinScenario = (): LabScenario =>
  kingdomHoldingAndWearing(REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN);

export const neighbourSkinScenario = (): LabScenario => {
  const scenario = visitScenario();
  scenario.store.applyFacts([heldSkin(BigInt(NEIGHBOUR), REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN)]);
  return scenario;
};

const kingdomHoldingAndWearing = (family: DrawnRealmSkin): LabScenario => {
  const scenario = paintedBuildingsScenario();
  const { owner } = scenario.store.require("Structure", HOME);
  scenario.store.applyFacts([
    heldSkin(BigInt(owner), family),
    { model: "RealmSkin", key: "0x5c10", value: wire({ ...HOME, family }) },
  ]);
  return scenario;
};

export const heldSkin = (account: bigint, skin: number): GameSyncFact => ({
  model: "AccountSkin",
  key: wireKey("AccountSkin", `${account}:${skin}`),
  value: wire({ account, skin, held: true }),
});
