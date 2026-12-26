import { useConnect, type Connector } from "@starknet-react/core";
import { useEffect, useRef, useState } from "react";
import type { Call } from "starknet";

import { useLatest } from "@/hooks/use-latest";
import { connectorHolding } from "@/ui/modules/identity/wallet-holder";
import { sendFromWallet, type WalletSendOutcome } from "@/ui/modules/identity/wallet-send";

import { type SendHold, UNHELD, usePanelClosed } from "./passkey-send";
import { type OnAccount, useWalletAction } from "./use-wallet-action";

export interface OwnerSendAsk {
  owner: string;
  calls: Call[];
  onLanded: () => void;
  onSent: (hash: string) => void;
  onAsking: (nonce: string) => (() => void) | void;
  onUnconfirmed: () => void;
  hold?: SendHold;
}

export const useOwnerSend = ({
  owner,
  calls,
  onLanded,
  onSent,
  onAsking,
  onUnconfirmed,
  hold = UNHELD,
}: OwnerSendAsk) => {
  const { connectors } = useConnect();
  const [outcome, setOutcome] = useState<Exclude<WalletSendOutcome, { kind: "landed" }> | { kind: "confirming" }>();
  const [holder, setHolder] = useState<Connector | null>();
  const panelClosed = usePanelClosed();
  const send: OnAccount = async (account, _connectorId, provider) => {
    setOutcome(undefined);
    const sent = await hold.during((kept) =>
      sendFromWallet(
        account,
        owner,
        calls,
        provider,
        (hash) => {
          setOutcome({ kind: "confirming" });
          onSent(hash);
        },
        panelClosed(),
        (nonce) => {
          const release = onAsking(nonce);
          kept();
          return release;
        },
      ),
    );
    if (sent === null || sent.kind === "abandoned") return;
    if (sent.kind === "landed") onLanded();
    else if (sent.kind === "unconfirmed") onUnconfirmed();
    else setOutcome(sent);
  };
  const wallet = useWalletAction("pay", send);
  const opening = useLatest({ owner, connectors });
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void connectorHolding(opening.current.owner, opening.current.connectors).then((found) => setHolder(found ?? null));
  }, [opening]);
  return { holder, wallet, outcome, isHeld: hold.isTaken };
};
