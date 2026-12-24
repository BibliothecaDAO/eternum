import { formatPurse } from "@bibliothecadao/types";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useDirectory } from "@/shell/herald";
import { holdingsOf } from "@/shell/value/holdings-pill";
import { lordsPurseTextOf } from "@/shell/value/ledger";
import { useLordsBalance } from "@/shell/value/use-lords-balance";
import { usePayer } from "@/shell/value/use-payer";

export interface Purse {
  lords: string | null;
  fragments: string | null;
}

export const usePurse = (): Purse | null => {
  const isSignedIn = useIdentitySession().status === "signed-in";
  const { payer } = usePayer();
  const { lords } = useLordsBalance(isSignedIn ? (payer ?? null) : null);
  const fragments = holdingsOf(useDirectory().data?.games ?? [], null)?.fragments ?? null;
  if (!isSignedIn || (lords === null && fragments === null)) return null;
  return {
    lords: lords === null ? null : lordsPurseTextOf(lords),
    fragments: fragments === null ? null : formatPurse(String(fragments)),
  };
};
