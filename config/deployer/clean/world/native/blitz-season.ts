import type { Account, RpcProvider } from "starknet";
import { nativeIdentifiers } from "../../../../../contracts/l3/world-native/schema/client.gen";
import schema from "../../../../../contracts/l3/world-native/schema/schema.json";
import { waitForSuccess } from "../../shared/declare";

const SETTLEMENT_SLOT = schema.logicClasses.find(({ name }) => name === "settlement")!.slot;

export async function openBlitzSeason(
  provider: RpcProvider,
  authority: Pick<Account, "execute">,
  games: string,
  seasonGameId: number,
): Promise<string> {
  const { transaction_hash } = await authority.execute(seasonCall(games, seasonGameId), { tip: 0 });
  await waitForSuccess(provider, transaction_hash);
  return transaction_hash;
}

function seasonCall(games: string, seasonGameId: number) {
  return {
    contractAddress: games,
    entrypoint: "authority_call",
    calldata: [String(nativeIdentifiers.family.BLITZ), String(SETTLEMENT_SLOT), "1", String(seasonGameId)],
  };
}
