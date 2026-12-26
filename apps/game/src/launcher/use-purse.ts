import { useIdentitySession } from "@/hooks/context/identity-session";
import { useDirectory } from "@/shell/herald";
import { holdingsOf } from "@/shell/value/holdings-pill";
import { useLordsBalance } from "@/shell/value/use-lords-balance";
import { usePayer } from "@/shell/value/use-payer";

export interface Purse {
  lords: bigint | null;
  fragments: number | null;
}

export const usePurse = (): Purse | null => {
  const isSignedIn = useIdentitySession().status === "signed-in";
  const { payer } = usePayer();
  const { lords } = useLordsBalance(isSignedIn ? (payer ?? null) : null);
  const games = useDirectory().data?.games;
  const fragments = games ? (holdingsOf(games, null)?.fragments ?? 0) : null;
  if (!isSignedIn || (lords === null && fragments === null)) return null;
  return { lords, fragments };
};
