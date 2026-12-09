import { seasonThanksCredits, type SeasonThanksCreditOf } from "@realms-world/identity";
import { creditIdOf } from "@realms-world/identity/account";

import { LAB_GAME, wire, wireKey, type LabFact } from "@/testing/frontier/facts";

const chainRowOf = ({ kind, body }: SeasonThanksCreditOf, account: bigint): LabFact => {
  const id = creditIdOf(body.id);
  const model = kind === "fragments" ? "FragmentCredit" : "PackCredit";
  const row =
    "amount" in body
      ? { game_id: body.gameId, id, account, amount: BigInt(body.amount) }
      : { game_id: body.gameId, id, account, pack_id: body.packId };
  return { model, key: wireKey(model, `${body.gameId}:${id}`), value: wire(row) };
};

export const seasonThanksRows = (player: string, realmsId: string): LabFact[] =>
  seasonThanksCredits({ chainId: LAB_GAME.chainId, gameId: LAB_GAME.gameId, realmsId }).map((credit) =>
    chainRowOf(credit, BigInt(player)),
  );
