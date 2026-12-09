import type { Account, RpcProvider } from "starknet";
import type { HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";
import { StructureType } from "@bibliothecadao/types";
import { nativeRuleConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeIdentifiers } from "../../../../../contracts/l3/world-native/schema/client.gen";
import schema from "../../../../../contracts/l3/world-native/schema/schema.json";
import { waitForSuccess } from "../../shared/declare";

const REALMS_PER_TRANSACTION = 50;

const CONSTRUCTION_SLOT = schema.logicClasses.find(({ name }) => name === "construction")!.slot;

export function catchUpRealms(snapshot: Pick<HeraldGameSnapshot, "models">): bigint[] {
  const structures = snapshot.models.find(({ model }) => model === "Structure")?.rows ?? [];
  return structures
    .map(({ value }) => value as { entity_id: unknown; base: { category: unknown; level: unknown } })
    .filter(
      ({ base }) =>
        Number(BigInt(String(base.category))) === StructureType.Realm &&
        Number(BigInt(String(base.level))) < nativeRuleConstants.CATCH_UP_LIMIT,
    )
    .map(({ entity_id }) => BigInt(String(entity_id)));
}

export function catchUpCalls(games: string, gameId: number, realms: readonly bigint[]) {
  const calls = [];
  for (let first = 0; first < realms.length; first += REALMS_PER_TRANSACTION) {
    const batch = realms.slice(first, first + REALMS_PER_TRANSACTION);
    const inner = [gameId, batch.length, ...batch].map(String);
    calls.push({
      contractAddress: games,
      entrypoint: "authority_call",
      calldata: [String(nativeIdentifiers.family.FRONTIER), String(CONSTRUCTION_SLOT), String(inner.length), ...inner],
    });
  }
  return calls;
}

export async function catchUpCastles(
  provider: RpcProvider,
  authority: Account,
  calls: ReturnType<typeof catchUpCalls>,
  submitted: (hash: string) => void,
): Promise<void> {
  for (const call of calls) {
    const result = await authority.execute(call, { tip: 0 });
    submitted(result.transaction_hash);
    await waitForSuccess(provider, result.transaction_hash);
  }
}
