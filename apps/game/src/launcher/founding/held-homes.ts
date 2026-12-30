import { canonicalRealm } from "@bibliothecadao/eternum";
import type { HeldRealm } from "@realms-world/identity";

import { useHeldRealms } from "@/hooks/use-holdings";

export interface HeldHome extends HeldRealm {
  name: string;
  order: number;
  resources: readonly string[];
  wonder: string | null;
  taken: boolean;
}

export const heldHome = (held: HeldRealm, taken = false): HeldHome => ({
  ...held,
  ...canonicalRealm(held.realmId),
  taken,
});

const wondersFirst = (a: HeldHome, b: HeldHome) =>
  Number(b.wonder !== null) - Number(a.wonder !== null) ||
  b.resources.length - a.resources.length ||
  a.realmId - b.realmId;

export const useHeldHomes = (takenRealmIds: readonly number[], picked: number | null) => {
  const { session, wallet, held } = useHeldRealms();
  const homes = (held.data ?? [])
    .map((each) => heldHome(each, takenRealmIds.includes(each.realmId)))
    .toSorted(wondersFirst);
  const free = homes.filter(({ taken }) => !taken);
  const unread = held.data === undefined;
  const ready = session !== null && (wallet === null || !unread);
  return {
    homes,
    chosen: free.find(({ realmId }) => realmId === picked) ?? free[0] ?? null,
    linked: wallet !== null,
    ready,
    failedOnce: unread && held.errorUpdateCount > 0,
    reread: held.isError && unread ? () => void held.refetch() : null,
    nothingToChoose: ready && homes.length === 0 && !held.isError,
  };
};
