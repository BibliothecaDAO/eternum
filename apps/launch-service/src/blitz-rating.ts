import type { RpcProvider } from "starknet";
import { nativeIdentifiers } from "../../../contracts/l3/world-native/schema/client.gen";
import schema from "../../../contracts/l3/world-native/schema/schema.json";

const PRIZES_SLOT = schema.logicClasses.find(({ name }) => name === "prizes")!.slot;

export async function readBlitzRating(
  provider: Pick<RpcProvider, "callContract">,
  games: string,
  account: string,
): Promise<number> {
  const calldata = [nativeIdentifiers.family.BLITZ, PRIZES_SLOT, 1, account].map(String);
  const [length, rating] = await provider.callContract(
    { contractAddress: games, entrypoint: "family_view", calldata },
    "latest",
  );
  if (Number(length) !== 1) throw new Error("The Blitz rating view did not answer one rating");
  return Number(rating);
}
