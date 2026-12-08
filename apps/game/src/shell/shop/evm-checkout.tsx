import { useState } from "react";
import type { BaseConnectedEthereumWallet } from "@privy-io/react-auth";
import type { OfferedPayToken } from "@realms-world/identity";
import { isTestnetEvmPaymentChain, type AllowedEvmPaymentChainId } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { FRAGMENTS_PAGE_WORDS, WALLET_WORDS } from "@/ui/design-system/kit/words";

import { CheckoutFailure, evmShortfallLine, type CheckoutStep } from "./checkout-failure";
import { EvmChainRefusedError, EvmFundsShortError, sendEvmPayment } from "./evm-wallet";
import { EXTERNAL_PAY_TOKEN_ICONS, PayTokenPicker, PayingFrom } from "./external-pay-tokens";
import { purchaseSummary, shopRefusalOf, type ShopGameRef, cancelCheckoutLabel } from "./fragment-payment";
import { useCheckoutStage, type CheckoutStage, type PaymentInFlight } from "./payment-in-flight";
import type { DirectPurchaseTarget } from "./fragments-route";
import { PrivyWallets, usePrivyCheckout } from "./privy-wallet";

export interface EvmCheckoutProps {
  readonly game: ShopGameRef;
  readonly privyAppId: string;
  readonly chainId: AllowedEvmPaymentChainId;
  readonly tokens: readonly OfferedPayToken[];
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

const EvmCheckout = (props: EvmCheckoutProps) => {
  const checkout = useCheckoutStage();
  return (
    <PrivyWallets appId={props.privyAppId} chain="ethereum">
      <EvmPayment {...props} checkout={checkout} />
    </PrivyWallets>
  );
};

type EvmPaymentProps = EvmCheckoutProps & { readonly checkout: CheckoutStage };

export const EvmPayment = (props: EvmPaymentProps) => {
  const payment = useEvmPayment(props);
  return (
    <AppPanel icon="brand-eth" title={FRAGMENTS_PAGE_WORDS.evmHeading(payment.isTestnet)}>
      <div className="flex flex-col gap-3" data-evm-checkout>
        <AppFigure
          tone="gold"
          value={FRAGMENTS_PAGE_WORDS.price(payment.summary.cents)}
          label={payment.summary.label}
        />
        {payment.wallet && (
          <PayingFrom
            wallet={payment.wallet.meta.name}
            address={payment.wallet.address}
            disabled={payment.stage !== "idle"}
            onChange={payment.changeWallet}
          />
        )}
        <EvmTokenChoice payment={payment} kind="primary" />
        <AppButton kind="quiet" onClick={props.onCancel}>
          {cancelCheckoutLabel(props.target)}
        </AppButton>
      </div>
    </AppPanel>
  );
};

export const EvmTokenPay = (props: EvmPaymentProps) => (
  <div className="flex flex-col gap-3" data-evm-checkout>
    <EvmTokenChoice payment={useEvmPayment(props)} kind="secondary" />
  </div>
);

const EvmTokenChoice = ({
  payment,
  kind,
}: {
  payment: ReturnType<typeof useEvmPayment>;
  kind: "primary" | "secondary";
}) => (
  <>
    <PayTokenPicker
      tokens={payment.tokens}
      chosenKey={payment.token.key}
      disabled={payment.stage !== "idle"}
      iconOf={({ key }) => EXTERNAL_PAY_TOKEN_ICONS[key]}
      onChoose={payment.setToken}
    />
    {payment.chainRefused && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.evmWrongChain(payment.isTestnet)} />}
    {payment.shortfall && <AppNotice tone="warn" line={evmShortfallLine(payment.shortfall)} />}
    {payment.refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[payment.refusal]} />}
    {payment.failure && !payment.refusal && (
      <CheckoutFailure step={payment.failure.step} error={payment.failure.error} retry={payment.press} />
    )}
    <AppButton
      kind={kind}
      size="lg"
      icon={EXTERNAL_PAY_TOKEN_ICONS[payment.token.key]}
      data-external-pay={payment.token.key}
      disabled={payment.stage !== "idle"}
      busy={payment.stage === "sending" ? WALLET_WORDS.checkWallet : undefined}
      onClick={payment.press}
    >
      {FRAGMENTS_PAGE_WORDS.payIn(payment.summary.cents, payment.token.symbol)}
    </AppButton>
  </>
);

const useEvmPayment = ({
  game,
  chainId,
  tokens,
  fragments,
  target,
  onPaid,
  checkout: { stage, setStage },
}: EvmPaymentProps) => {
  const [chainRefused, setChainRefused] = useState(false);
  const [shortfall, setShortfall] = useState<EvmFundsShortError["shortfall"] | null>(null);
  const [failure, setFailure] = useState<{ step: CheckoutStep; error: unknown } | null>(null);

  const [token, setToken] = useState<OfferedPayToken>(tokens[0]!);
  const summary = purchaseSummary(fragments, target);
  const refusal = shopRefusalOf(failure?.error);

  const askQuote = () =>
    identityClient.quoteExternalPayment(
      target
        ? { chainId: game.chainId, gameId: game.gameId, target, rail: "evm", token: token.key, networkChainId: chainId }
        : {
            chainId: game.chainId,
            gameId: game.gameId,
            fragments,
            rail: "evm",
            token: token.key,
            networkChainId: chainId,
          },
    );

  const pay = async (payer: BaseConnectedEthereumWallet, quoting: ReturnType<typeof askQuote>) => {
    if (stage !== "idle") return;
    setFailure(null);
    setChainRefused(false);
    setShortfall(null);
    setStage("sending");
    let step: CheckoutStep = "price";
    try {
      const { quote } = await quoting;
      if (quote.chainId !== chainId) {
        throw new Error(`EVM payment quote chainId ${quote.chainId} does not match configured chain ${chainId}`);
      }
      step = "wallet";
      const hash = await sendEvmPayment(await payer.getEthereumProvider(), {
        chainId,
        token: quote.token,
        symbol: quote.symbol,
        decimals: quote.decimals,
        treasury: quote.treasury,
        units: quote.units,
        memo: quote.memo,
      });
      onPaid({
        quoteId: quote.id,
        rail: "evm",
        fragments: target ? 0 : fragments,
        ...(target ? { target } : {}),
        owner: null,
        nonce: null,
        hash: hash,
        expiresAt: quote.expiresAt,
        at: Date.now(),
      });
    } catch (caught) {
      if (caught instanceof EvmChainRefusedError) {
        setChainRefused(true);
      } else if (caught instanceof EvmFundsShortError) {
        setShortfall(caught.shortfall);
      } else {
        setFailure({ step, error: caught });
      }
      setStage("idle");
    }
  };

  const { wallet, press, changeWallet } = usePrivyCheckout(
    "ethereum",
    askQuote,
    (connected, quoting) => void pay(connected, quoting),
  );
  const isTestnet = isTestnetEvmPaymentChain(chainId);
  return {
    tokens,
    token,
    setToken,
    stage,
    summary,
    refusal,
    chainRefused,
    shortfall,
    failure,
    wallet,
    press,
    changeWallet,
    isTestnet,
  };
};

export default EvmCheckout;
