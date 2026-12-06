import { seasonThanksCreditId } from "@realms-world/identity";
import { hash } from "starknet";

import { wire, wireKey, type LabFact } from "./facts";

const THANKS_FRAGMENTS = 100n;
const THANKS_PACK = "Expedition";

const creditRow = (
  model: "FragmentCredit" | "PackCredit",
  row: { game_id: number; id: bigint; account: bigint } & Record<string, unknown>,
): LabFact => ({
  model,
  key: wireKey(model, `${row.game_id}:${row.id}`),
  value: wire(row),
});

export const seasonThanksCredits = (player: string, realmsId: string): LabFact[] => {
  const id = (credit: "fragments" | "pack") => BigInt(hash.starknetKeccak(seasonThanksCreditId(credit, realmsId)));
  const account = BigInt(player);
  return [
    creditRow("FragmentCredit", { game_id: 1, id: id("fragments"), account, amount: THANKS_FRAGMENTS }),
    creditRow("PackCredit", { game_id: 1, id: id("pack"), account, pack_id: THANKS_PACK }),
  ];
};
