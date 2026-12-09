import { useState } from "react";
import type { BaseConnectedEthereumWallet } from "@privy-io/react-auth";
import type { ExternalPaymentQuote, OfferedPayToken } from "@realms-world/identity";
import { isTestnetEvmPaymentChain, type AllowedEvmPaymentChainId, type ExternalPayTokenKey } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { CheckoutFailure, evmShortfallLine, type CheckoutStep } from "./checkout-failure";
import { EvmChainRefusedError, EvmFundsShortError, sendEvmPayment } from "./evm-wallet";
import { externalPayTokenIcon, PayTokenPicker, PayingFrom } from "./external-pay-tokens";
import { purchaseSummary, shopRefusalOf, type ShopGameRef, cancelCheckoutLabel } from "./fragment-payment";
import type { CheckoutStage, PaymentInFlight } from "./payment-in-flight";
import { WALLET_FAMILY_MARKS } from "./payment-method-marks";
import type { DirectPurchaseTarget } from "./fragments-route";

interface EvmPaymentProps {
  readonly wallet: BaseConnectedEthereumWallet;
  readonly onChangeWallet: () => void;
  readonly checkout: CheckoutStage;
  readonly game: ShopGameRef;
  readonly chainId: AllowedEvmPaymentChainId;
  readonly tokens: readonly OfferedPayToken[];
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

export type DirectEvmRail = Pick<EvmPaymentProps, "chainId" | "tokens">;

interface DirectEvmOrder {
  readonly game: ShopGameRef;
  readonly chainId: AllowedEvmPaymentChainId;
  readonly token: ExternalPayTokenKey;
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget | undefined;
}

export const quoteDirectEvm = ({ game, chainId, token, fragments, target }: DirectEvmOrder) =>
  identityClient.quoteExternalPayment(
    target
      ? { chainId: game.chainId, gameId: game.gameId, target, rail: "evm", token, networkChainId: chainId }
      : { chainId: game.chainId, gameId: game.gameId, fragments, rail: "evm", token, networkChainId: chainId },
  );

export const sendDirectEvmPayment = async (
  payer: BaseConnectedEthereumWallet,
  { quote }: ExternalPaymentQuote,
  { chainId, fragments, target }: DirectEvmOrder,
): Promise<PaymentInFlight> => {
  if (quote.chainId !== chainId) {
    throw new Error(`EVM payment quote chainId ${quote.chainId} does not match configured chain ${chainId}`);
  }
  const hash = await sendEvmPayment(await payer.getEthereumProvider(), {
    chainId,
    token: quote.token,
    symbol: quote.symbol,
    decimals: quote.decimals,
    treasury: quote.treasury,
    units: quote.units,
    memo: quote.memo,
  });
  return {
    quoteId: quote.id,
    rail: "evm",
    fragments: target ? 0 : fragments,
    ...(target ? { target } : {}),
    owner: null,
    nonce: null,
    hash,
    expiresAt: quote.expiresAt,
    at: Date.now(),
  };
};

export const EvmPayment = (props: EvmPaymentProps) => {
  const payment = useEvmPayment(props);
  return (
    <AppPanel icon={WALLET_FAMILY_MARKS.evm} title={words.fragmentsPage.evmHeading(payment.isTestnet)}>
      <div className="flex flex-col gap-3" data-evm-checkout>
        <AppFigure tone="gold" value={words.fragmentsPage.price(payment.summary.cents)} label={payment.summary.label} />
        <PayingFrom
          wallet={props.wallet.meta.name}
          address={props.wallet.address}
          disabled={payment.stage !== "idle"}
          onChange={props.onChangeWallet}
        />
        <EvmTokenChoice payment={payment} />
        <AppButton kind="quiet" onClick={props.onCancel}>
          {cancelCheckoutLabel(props.target)}
        </AppButton>
      </div>
    </AppPanel>
  );
};

const EvmTokenChoice = ({ payment }: { payment: ReturnType<typeof useEvmPayment> }) => (
  <>
    <PayTokenPicker
      tokens={payment.tokens}
      chosenKey={payment.token.key}
      disabled={payment.stage !== "idle"}
      iconOf={({ key }) => externalPayTokenIcon(key)}
      onChoose={payment.setToken}
    />
    {payment.chainRefused && <AppNotice tone="warn" line={words.fragmentsPage.evmWrongChain(payment.isTestnet)} />}
    {payment.shortfall && <AppNotice tone="warn" line={evmShortfallLine(payment.shortfall)} />}
    {payment.refusal && <AppNotice tone="warn" line={words.fragmentsPage.refused[payment.refusal]} />}
    {payment.failure && !payment.refusal && (
      <CheckoutFailure step={payment.failure.step} error={payment.failure.error} retry={payment.press} />
    )}
    <AppButton
      kind="primary"
      size="lg"
      icon={externalPayTokenIcon(payment.token.key)}
      data-external-pay={payment.token.key}
      disabled={payment.stage !== "idle"}
      busy={payment.stage === "sending" ? words.wallet.checkWallet : undefined}
      onClick={payment.press}
    >
      {words.fragmentsPage.payIn(payment.summary.cents, payment.token.symbol)}
    </AppButton>
  </>
);

const useEvmPayment = ({
  wallet,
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

  const order = { game, chainId, token: token.key, fragments, target };
  const askQuote = () => quoteDirectEvm(order);

  const pay = async (payer: BaseConnectedEthereumWallet, quoting: ReturnType<typeof askQuote>) => {
    if (stage !== "idle") return;
    setFailure(null);
    setChainRefused(false);
    setShortfall(null);
    setStage("sending");
    let step: CheckoutStep = "price";
    try {
      const quote = await quoting;
      step = "wallet";
      onPaid(await sendDirectEvmPayment(payer, quote, order));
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

  const press = () => void pay(wallet, askQuote());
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
    press,
    isTestnet,
  };
};
