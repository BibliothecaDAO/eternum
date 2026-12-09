import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { STARKNET_WALLET_FRAGMENTS, starknetWalletCreditId } from "@bibliothecadao/eternum/starknet-wallet-grant";

import { type LabScenario, wire } from "@/testing/frontier/facts";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";

const HOME = { game_id: 1, entity_id: 7 };

export const starknetSkinScenario = (): LabScenario => {
  const scenario = paintedBuildingsScenario();
  const owner = scenario.store.require("Structure", HOME).owner;
  const credit = { game_id: HOME.game_id, id: starknetWalletCreditId(BigInt(owner)) };
  scenario.store.applyFacts([
    {
      model: "FragmentCredit",
      key: scenario.store.wireKeyOf("FragmentCredit", credit)!,
      value: wire({ ...credit, account: owner, amount: BigInt(STARKNET_WALLET_FRAGMENTS) }),
    },
    { model: "RealmSkin", key: "0x5c10", value: wire({ ...HOME, family: REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN }) },
  ]);
  return scenario;
};
