import { readStandingFrontierBeast } from "@bibliothecadao/eternum";
import { petKindOf, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { type LabScenario, wire } from "@/testing/frontier/facts";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import { housePet } from "./meadow-answers";
import { campFightScenario } from "./camp-fight-scenario";
import { placeBuilding } from "./actions-scenario";

export const petWinScenario = (): LabScenario => {
  const fight = campFightScenario();
  const home = { game_id: 1, entity_id: 7n };
  const labor = { ...home, resource_type: ResourcesIds.Labor };
  fight.store.applyFacts([
    {
      model: "ResourceBalance",
      key: fight.store.wireKeyOf("ResourceBalance", labor)!,
      value: wire({ ...labor, balance: 4000n * RESOURCE_PRECISION_BIGINT }),
    },
  ] as never);
  return {
    ...fight,
    answer: (command, chain, now) => {
      if (command.kind === "HousePet") return housePet(command, chain, now);
      if (command.kind === "CreateBuilding") return placeBuilding(command, chain, now);
      const answer = fight.answer(command, chain, now);
      const payout = answer.findIndex((f) => f.key === "payout");
      if (payout < 0) return answer;
      const beast = readStandingFrontierBeast(chain, home.game_id, SITE)!;
      const kind = petKindOf({ model: beast.beast });
      const pet = { kind, looks: 0x80808080n, pet_id: 1n };
      const rules = chain.require("PetRules", { game_id: home.game_id });
      const story = {
        PetFreed: { ...pet, structure_id: home.entity_id, explorer_id: command.fields.attacker_id, site_id: SITE },
      };
      answer.splice(
        payout + 1,
        0,
        {
          model: "Pet",
          key: "0x1ae1",
          value: wire({
            ...pet,
            game_id: home.game_id,
            home_id: home.entity_id,
            inner_col: 0,
            inner_row: 0,
            born_at: now,
            first_parent: 0n,
            second_parent: 0n,
            strength_bps: rules.kind_strengths_bps[kind - 1],
          }),
        },
        {
          model: "PetsFreed",
          key: chain.wireKeyOf("PetsFreed", home) ?? "0x1ad9",
          value: wire({ ...home, kinds: 1n << BigInt(kind - 1), misses: 0n }),
        },
        {
          model: "StoryEvent",
          key: "freed",
          value: wire({ ...home, version: 1, owner: fight.player, tx_hash: "0x0", story, timestamp: now }),
        },
      );
      return answer;
    },
  };
};
