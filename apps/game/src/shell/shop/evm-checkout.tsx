import { useState } from "react";
import type { BaseConnectedEthereumWallet } from "@privy-io/react-auth";
import type { OfferedPayToken } from "@realms-world/identity";
import { isTestnetEvmPaymentChain, type AllowedEvmPaymentChainId } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";

import { EvmChainRefusedError, EvmContractWalletEthError, sendEvmPayment } from "./evm-wallet";
import { EXTERNAL_PAY_TOKEN_ICONS, ExternalPayTokens, PayingFrom } from "./external-pay-tokens";
import {
  purchaseSummary,
  shopRefusalOf,
  type SentPayment,
  type ShopGameRef,
  cancelCheckoutLabel,
  useReportPaymentBusy,
} from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";
import { PrivyWallets, usePrivyWallet } from "./privy-wallet";

interface EvmCheckoutProps {
  readonly game: ShopGameRef;
  readonly privyAppId: string;
  readonly chainId: AllowedEvmPaymentChainId;
  readonly tokens: readonly OfferedPayToken[];
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: SentPayment) => void;
  readonly onCancel: () => void;
}

const EvmCheckout = (props: EvmCheckoutProps) => (
  <PrivyWallets appId={props.privyAppId} chain="ethereum">
    <EvmPayment {...props} />
  </PrivyWallets>
);

const EvmPayment = ({ game, chainId, tokens, fragments, target, onPaid, onCancel }: EvmCheckoutProps) => {
  const [stage, setStage] = useState<"idle" | "sending" | "verifying">("idle");
  useReportPaymentBusy(stage !== "idle");
  const [chainRefused, setChainRefused] = useState(false);
  const [contractWallet, setContractWallet] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [token, setToken] = useState<OfferedPayToken>(tokens[0]!);
  const summary = purchaseSummary(fragments, target);
  const refusal = shopRefusalOf(error);

  const pay = async (payer: BaseConnectedEthereumWallet) => {
    if (stage !== "idle") return;
    setError(null);
    setChainRefused(false);
    setContractWallet(false);
    setStage("sending");
    try {
      const { quote } = await identityClient.quoteExternalPayment(
        target
          ? {
              chainId: game.chainId,
              gameId: game.gameId,
              target,
              rail: "evm",
              token: token.key,
              networkChainId: chainId,
            }
          : {
              chainId: game.chainId,
              gameId: game.gameId,
              fragments,
              rail: "evm",
              token: token.key,
              networkChainId: chainId,
            },
      );
      if (quote.chainId !== chainId) {
        throw new Error(`EVM payment quote chainId ${quote.chainId} does not match configured chain ${chainId}`);
      }
      const hash = await sendEvmPayment(await payer.getEthereumProvider(), {
        chainId,
        token: quote.token,
        treasury: quote.treasury,
        units: quote.units,
        memo: quote.memo,
      });
      onPaid({
        quoteId: quote.id,
        hash,
        fragments: target ? 0 : fragments,
        ...(target ? { target } : {}),
        rail: "evm",
      });
      setStage("verifying");
      await identityClient.payExternalPayment(quote.id, hash).catch(() => {});
    } catch (caught) {
      if (caught instanceof EvmChainRefusedError) {
        setChainRefused(true);
      } else if (caught instanceof EvmContractWalletEthError) {
        setContractWallet(true);
      } else {
        setError(caught);
      }
      setStage("idle");
    }
  };

  const { wallet, connect } = usePrivyWallet("ethereum", (connected) => void pay(connected));
  const press = () => (wallet ? void pay(wallet) : connect(true));
  const isTestnet = isTestnetEvmPaymentChain(chainId);

  return (
    <AppPanel icon="brand-eth" title={FRAGMENTS_PAGE_WORDS.evmHeading(isTestnet)}>
      <div className="flex flex-col gap-3" data-evm-checkout>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(summary.cents)} label={summary.label} />
        {wallet && (
          <PayingFrom
            wallet={wallet.meta.name}
            address={wallet.address}
            disabled={stage !== "idle"}
            onChange={() => connect(false)}
          />
        )}
        <ExternalPayTokens tokens={tokens} chosen={token} disabled={stage !== "idle"} onChoose={setToken} />
        {chainRefused && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.evmWrongChain(isTestnet)} />}
        {contractWallet && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.evmContractWalletEth} />}
        {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
        {error !== null && !refusal && <ServiceFailure service="season" error={error} retry={press} />}
        <div className="flex flex-wrap gap-2">
          <AppButton
            kind="primary"
            size="lg"
            icon={EXTERNAL_PAY_TOKEN_ICONS[token.key]}
            data-external-pay={token.key}
            disabled={stage !== "idle"}
            busy={
              stage === "sending"
                ? FRAGMENTS_PAGE_WORDS.evmSending
                : stage === "verifying"
                  ? FRAGMENTS_PAGE_WORDS.externalVerifying
                  : undefined
            }
            onClick={press}
          >
            {FRAGMENTS_PAGE_WORDS.payIn(summary.cents, token.symbol)}
          </AppButton>
          <AppButton kind="quiet" disabled={stage !== "idle"} onClick={onCancel}>
            {cancelCheckoutLabel(target)}
          </AppButton>
        </div>
      </div>
    </AppPanel>
  );
};

export default EvmCheckout;
