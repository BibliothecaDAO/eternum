import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";

import { type LabScenario, wire, wireKey } from "@/testing/frontier/facts";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";

const HOME = { game_id: 1, entity_id: 7 };

export const starknetSkinScenario = (): LabScenario => {
  const scenario = paintedBuildingsScenario();
  const owner = scenario.store.require("Structure", HOME).owner;
  const held = { account: owner, skin: REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN };
  scenario.store.applyFacts([
    {
      model: "AccountSkin",
      key: wireKey("AccountSkin", `${held.account}:${held.skin}`),
      value: wire({ ...held, held: true }),
    },
    { model: "RealmSkin", key: "0x5c10", value: wire({ ...HOME, family: REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN }) },
  ]);
  return scenario;
};
