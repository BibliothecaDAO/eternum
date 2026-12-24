import "./lords-balance-pill.css";

import { sharedWords, formatPurse } from "@bibliothecadao/types";

import { useLocation } from "react-router-dom";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { Icon } from "@/ui/design-system/icon";

import { useDirectory } from "../herald";
import { FRAGMENTS_PATH, shopGameOf } from "../shop/fragments-route";
import { holdingsOf } from "./holdings-pill";
import { lordsPurseTextOf } from "./ledger";
import { useLordsBalance } from "./use-lords-balance";
import { usePayer } from "./use-payer";

const TopBarHoldings = () => {
  const { payer } = usePayer();
  const { lords } = useLordsBalance(payer ?? null);
  const directory = useDirectory();
  const { pathname, search } = useLocation();
  const games = directory.data?.games ?? [];
  const holdings = holdingsOf(games, pathname === FRAGMENTS_PATH ? shopGameOf(search, games) : null);
  const fragments = holdings?.fragments ?? null;
  if (lords === null && fragments === null) return null;
  return (
    <span className="app-bar__holdings" data-topbar-holdings>
      {lords !== null && (
        <span
          className="app-bar__balance app-bar__well"
          data-lords-balance
          aria-label={`${lordsPurseTextOf(lords)} ${sharedWords.lords}`}
        >
          <Icon name="lords" size={18} />
          <span>{lordsPurseTextOf(lords)}</span>
        </span>
      )}
      {fragments !== null && (
        <span
          className="app-bar__balance app-bar__well"
          data-fragments-balance
          aria-label={`${formatPurse(String(fragments))} ${sharedWords.fragments.other}`}
        >
          <Icon name="fragment" size={18} />
          <span>{formatPurse(String(fragments))}</span>
        </span>
      )}
    </span>
  );
};

export const LordsBalancePill = () => {
  const identity = useIdentitySession();
  if (identity.status !== "signed-in") return null;
  return <TopBarHoldings />;
};
