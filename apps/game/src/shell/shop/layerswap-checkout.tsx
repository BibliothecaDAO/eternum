import { useState } from "react";
import type { BaseConnectedEthereumWallet, BaseConnectedSolanaWallet } from "@privy-io/react-auth";
import { IdentityRequestError, type LayerswapQuote } from "@realms-world/identity";
import { layerswapSourcesOf, type LayerswapWalletFamily } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import type { IconMeaning } from "@/ui/design-system/icon";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { FRAGMENTS_PAGE_WORDS, WALLET_WORDS } from "@/ui/design-system/kit/words";

import { CheckoutFailure, evmShortfallLine, type CheckoutStep } from "./checkout-failure";
import { EvmTokenPay, type EvmCheckoutProps } from "./evm-checkout";
import { EvmFundsShortError } from "./evm-wallet";
import { PayingFrom } from "./external-pay-tokens";
import {
  cancelCheckoutLabel,
  purchaseSummary,
  shopRefusalOf,
  type PaymentRailKey,
  type ShopGameRef,
} from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";
import { sendLayerswapEvmDeposit, sendLayerswapSolanaDeposit } from "./layerswap-deposit";
import { useCheckoutStage, type CheckoutStage, type PaymentInFlight } from "./payment-in-flight";
import { PrivyWallets, usePrivyWallet } from "./privy-wallet";

interface LayerswapCheckoutProps {
  readonly game: ShopGameRef;
  readonly privyAppId: string;
  readonly family: LayerswapWalletFamily;
  readonly directEvm?: Pick<EvmCheckoutProps, "chainId" | "tokens">;
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

const FAMILY_FACES = {
  evm: { chain: "ethereum", icon: "brand-eth", rail: "evm", heading: FRAGMENTS_PAGE_WORDS.evmHeading(false) },
  solana: { chain: "solana", icon: "brand-sol", rail: "solana", heading: FRAGMENTS_PAGE_WORDS.solanaHeading(false) },
} as const satisfies Record<
  LayerswapWalletFamily,
  { chain: "ethereum" | "solana"; icon: IconMeaning; rail: PaymentRailKey; heading: string }
>;

const LayerswapCheckout = (props: LayerswapCheckoutProps) => {
  const checkout = useCheckoutStage();
  return (
    <PrivyWallets appId={props.privyAppId} chain={FAMILY_FACES[props.family].chain}>
      <LayerswapPayment {...props} checkout={checkout} />
    </PrivyWallets>
  );
};

const LayerswapPayment = ({
  game,
  family,
  fragments,
  target,
  onPaid,
  onCancel,
  privyAppId,
  directEvm,
  checkout,
}: LayerswapCheckoutProps & { readonly checkout: CheckoutStage }) => {
  const { stage, setStage } = checkout;
  const face = FAMILY_FACES[family];
  const [short, setShort] = useState(false);
  const [shortfall, setShortfall] = useState<EvmFundsShortError["shortfall"] | null>(null);
  const [failure, setFailure] = useState<{ step: CheckoutStep; error: unknown } | null>(null);
  const summary = purchaseSummary(fragments, target);
  const refusal = shopRefusalOf(failure?.error);

  const askQuote = (sourceAddress: string) =>
    identityClient.quoteLayerswapPayment(
      target
        ? { chainId: game.chainId, gameId: game.gameId, target, family, sourceAddress }
        : { chainId: game.chainId, gameId: game.gameId, fragments, family, sourceAddress },
    );

  const deposit = async (payer: BaseConnectedEthereumWallet | BaseConnectedSolanaWallet, quote: LayerswapQuote) =>
    payer.type === "ethereum"
      ? sendLayerswapEvmDeposit(await payer.getEthereumProvider(), quote.quote)
      : sendLayerswapSolanaDeposit(payer.provider, quote.quote);

  const pay = async (payer: BaseConnectedEthereumWallet | BaseConnectedSolanaWallet) => {
    if (stage !== "idle") return;
    setFailure(null);
    setShort(false);
    setShortfall(null);
    setStage("sending");
    let step: CheckoutStep = "price";
    try {
      const quote = await askQuote(payer.address);
      step = "wallet";
      await deposit(payer, quote);
      onPaid(paymentOf(quote, face.rail, fragments, target));
    } catch (caught) {
      if (isWalletShort(caught)) setShort(true);
      else if (caught instanceof EvmFundsShortError) setShortfall(caught.shortfall);
      else setFailure({ step, error: caught });
      setStage("idle");
    }
  };

  const { wallet, press, changeWallet } = usePrivyWallet(face.chain, (connected) => void pay(connected));
  const symbols = [...new Set(layerswapSourcesOf(family).map((source) => source.token))];

  return (
    <AppPanel icon={face.icon} title={face.heading}>
      <div className="flex flex-col gap-3" data-layerswap-checkout={family}>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(summary.cents)} label={summary.label} />
        {wallet && (
          <PayingFrom
            wallet={wallet.meta.name}
            address={wallet.address}
            disabled={stage !== "idle"}
            onChange={changeWallet}
          />
        )}
        {short && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.tooLittle(summary.cents, symbols)} />}
        {shortfall && <AppNotice tone="warn" line={evmShortfallLine(shortfall)} />}
        {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
        {failure && !refusal && <CheckoutFailure step={failure.step} error={failure.error} retry={press} />}
        <div className="flex flex-wrap gap-2">
          <AppButton
            kind="primary"
            size="lg"
            icon={face.icon}
            disabled={stage !== "idle"}
            busy={stage === "sending" ? WALLET_WORDS.checkWallet : undefined}
            onClick={press}
          >
            {FRAGMENTS_PAGE_WORDS.pay(summary.cents)}
          </AppButton>
          <AppButton kind="quiet" onClick={onCancel}>
            {cancelCheckoutLabel(target)}
          </AppButton>
        </div>
        {directEvm && (
          <EvmTokenPay
            {...{ game, fragments, target, onPaid, onCancel, privyAppId, checkout }}
            chainId={directEvm.chainId}
            tokens={directEvm.tokens}
          />
        )}
      </div>
    </AppPanel>
  );
};

const isWalletShort = (error: unknown) => error instanceof IdentityRequestError && error.code === "wallet_short";

const paymentOf = (
  { quote }: LayerswapQuote,
  rail: PaymentRailKey,
  fragments: number,
  target: DirectPurchaseTarget | undefined,
): PaymentInFlight => ({
  quoteId: quote.id,
  rail,
  fragments: target ? 0 : fragments,
  ...(target ? { target } : {}),
  owner: null,
  nonce: null,
  hash: null,
  expiresAt: quote.expiresAt,
  at: Date.now(),
});

export default LayerswapCheckout;
