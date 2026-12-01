import { useIdentitySession } from "@/hooks/context/identity-session";

import { useDirectory } from "../herald";
import { useSealCode } from "../play/seal-code";
import { holdingsOf } from "./holdings-pill";

export const useOwnSealHeld = (): boolean => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? (identity.session.user.realmsId ?? null) : null;
  const seal = useSealCode(owner);
  const games = useDirectory().data?.games ?? [];
  return seal.data?.held === true || holdingsOf(games, null)?.ancientSeal === true;
};
