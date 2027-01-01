import {
  accountSkins,
  devCosmeticsUnlocked,
  holdsRealmSkin,
  holdsWonder,
  troopSkinSlot,
} from "@bibliothecadao/eternum";

import { ASPECT_KNIGHT_SKINS, TROOP_SKINS } from "@bibliothecadao/types";

import { type LabScenario, wire, wireKey } from "@/testing/frontier/facts";
import { heldSkin } from "./held-skin-scenario";
import { withBarracks } from "./realm-scenario";
import { spireScenario } from "./spire-scenario";

const HOME = { game_id: 1, entity_id: 7 };

export const wonderSkinScenario = (): LabScenario => {
  const scenario = withBarracks(spireScenario());
  const realm = scenario.store.require("Structure", HOME);
  scenario.store.applyFacts([
    {
      model: "Structure",
      key: scenario.store.wireKeyOf("Structure", HOME)!,
      value: wire({ ...realm, metadata: { ...realm.metadata, has_wonder: true } }),
    },
    { model: "HomeAspect", key: "0x5c11", value: wire({ game_id: HOME.game_id, home: HOME.entity_id, aspect: 3 }) },
    ...Object.values(ASPECT_KNIGHT_SKINS).map(({ skin }) => heldSkin(BigInt(realm.owner), skin)),
  ]);
  return withSkinEquip(scenario);
};

export function withSkinEquip(scenario: LabScenario): LabScenario {
  return {
    ...scenario,
    entersFromHome: true,
    answer: (command, chain, now) => {
      if (command.kind !== "SetAccountSkin") return scenario.answer(command, chain, now);
      const slot = Number(command.fields.slot);
      const skin = Number(command.fields.skin);
      const account = BigInt(scenario.player);
      const home = chain.get("Structure", HOME);
      const holding = {
        skins: accountSkins(chain, account),
        aspect: 1,
        hasWonder: !!home && home.owner === account && holdsWonder(home),
        devUnlocked: devCosmeticsUnlocked(chain.get("GameRegistry", { game_id: 1 })),
      };
      const held =
        slot === 0
          ? holdsRealmSkin(holding, skin)
          : skin === 0 ||
            (holding.skins.includes(skin) &&
              TROOP_SKINS.some((item) => item.skin === skin && troopSkinSlot(item.troop) === slot));
      if (!held) throw new Error("skin not held for slot");
      return [
        {
          model: "EquippedSkin",
          key: wireKey("EquippedSkin", `${account}:${slot}`),
          value: wire({ account, slot, skin }),
        },
      ];
    },
  };
}
