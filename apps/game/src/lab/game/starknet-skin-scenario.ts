import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { starknetWalletCredit } from "@bibliothecadao/eternum/starknet-wallet-grant";

import { type LabScenario, wire, wireKey } from "@/testing/frontier/facts";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";

const HOME = { game_id: 1, entity_id: 7 };

export const starknetSkinScenario = (): LabScenario => {
  const scenario = paintedBuildingsScenario();
  const owner = scenario.store.require("Structure", HOME).owner;
  const { id, amount } = starknetWalletCredit(BigInt(owner));
  const credit = { game_id: HOME.game_id, id };
  scenario.store.applyFacts([
    {
      model: "FragmentCredit",
      key: wireKey("FragmentCredit", `${HOME.game_id}:${id}`),
      value: wire({ ...credit, account: owner, amount: BigInt(amount) }),
    },
    { model: "RealmSkin", key: "0x5c10", value: wire({ ...HOME, family: REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN }) },
  ]);
  return scenario;
};
