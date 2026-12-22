import { useConnect, useDisconnect, useProvider } from "@starknet-react/core";
import type { Connector } from "@starknet-react/core";
import { useCallback, useRef, useState } from "react";
import type { AccountInterface, ProviderInterface } from "starknet";

import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";
import { failureSentence, WrongNetworkError } from "@/ui/modules/identity/identity-failures";
import { assertWalletOnL2 } from "@/ui/modules/identity/l2-wallet";
import { rememberOpened } from "@/ui/modules/identity/wallet-holder";
import { WrongWalletError } from "@/ui/modules/identity/wallet-send";

/** The opened wallet's account, connected on the build's L2, with its connector's id and the L2 provider. */
export type OnAccount = (account: AccountInterface, connectorId: string, provider: ProviderInterface) => Promise<void>;

/**
 * One wallet action at a time: `open` connects a connector's wallet and hands its account to `onAccount`, `pending`
 * names the connector under way, `signing` says its account is in hand and being used, and `error` is the one line of
 * why it stopped. A wallet may never answer the connection (its window closed, or blocked by the browser), so a new
 * `open` while connecting starts over and the one it replaces is ignored; once an account is in hand, nothing else
 * starts until it is done, so nothing is signed or sent twice.
 */
export const useWalletAction = (failure: "link" | "pay", onAccount: OnAccount) => {
  const { provider } = useProvider();
  const connect = useL2Account();
  const [pending, setPending] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const inHand = useRef(false);

  const open = async (connector: Connector) => {
    if (inHand.current) return;
    const attempt = ++latest.current;
    const current = () => attempt === latest.current;
    setPending(connector.id);
    setError(null);
    try {
      const account = await connect(connector);
      if (!current()) return;
      inHand.current = true;
      setSigning(true);
      await onAccount(account, connector.id, provider);
    } catch (cause) {
      if (current()) setError(walletFailureLine(failure, cause));
    } finally {
      if (current()) {
        inHand.current = false;
        setSigning(false);
        setPending(null);
      }
    }
  };
  return { open, pending, signing, error };
};

const walletFailureLine = (failure: "link" | "pay", cause: unknown) =>
  cause instanceof WrongWalletError ? words.wallet.wrongWallet(shortAddress(cause.owner)) : failureLine(failure, cause);

const failureLine = (failure: "link" | "pay", cause: unknown) => {
  if (failure === "link") return failureSentence("link", cause);
  console.error("wallet_payment_failed", { error: cause instanceof Error ? cause.message : cause });
  return cause instanceof WrongNetworkError ? failureSentence("link", cause) : words.wallet.paymentFailed;
};

/** The chosen wallet, connected and on the build's L2. */
const useL2Account = () => {
  const { connectAsync, connector: connectedConnector } = useConnect();
  const { disconnectAsync } = useDisconnect();
  const { provider } = useProvider();
  return useCallback(
    async (connector: Connector): Promise<AccountInterface> => {
      if (connectedConnector) await disconnectAsync();
      await connectAsync({ connector });
      assertWalletOnL2(await connector.chainId());
      // Use the selected connector immediately; React's account state may still describe the previous wallet.
      const account = await connector.account(provider);
      rememberOpened(account.address, connector.id);
      return account;
    },
    [connectAsync, connectedConnector, disconnectAsync, provider],
  );
};
