import { hash, type RpcProvider } from "starknet";

type StorageReader = Pick<RpcProvider, "getStorageAt">;

const STORAGE_ADDRESSES = 2n ** 251n - 256n;

const rosterStorage = (member: string, ...keys: number[]) =>
  BigInt(
    [hash.getSelectorFromName(member), ...keys].reduce<string>(
      (base, key) => hash.computePedersenHash(base, key),
      hash.getSelectorFromName("roster"),
    ),
  ) % STORAGE_ADDRESSES;

const readRosterStorage = async (provider: StorageReader, games: string, member: string, ...keys: number[]) =>
  BigInt(await provider.getStorageAt(games, rosterStorage(member, ...keys), "latest"));

export const recordedRosterSize = async (provider: StorageReader, games: string, gameId: number): Promise<number> =>
  Number(await readRosterStorage(provider, games, "sizes", gameId));

export async function recordedRoster(provider: StorageReader, games: string, gameId: number): Promise<bigint[]> {
  const size = await recordedRosterSize(provider, games, gameId);
  return Promise.all(
    Array.from({ length: size }, (_, index) => readRosterStorage(provider, games, "players", gameId, index)),
  );
}
