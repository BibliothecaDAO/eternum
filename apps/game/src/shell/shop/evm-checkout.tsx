import { useState } from "react";
import type { BaseConnectedEthereumWallet } from "@privy-io/react-auth";
import type { OfferedPayToken } from "@realms-world/identity";
import { isTestnetEvmPaymentChain, type AllowedEvmPaymentChainId } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { FRAGMENTS_PAGE_WORDS, WALLET_WORDS } from "@/ui/design-system/kit/words";

import { CheckoutFailure, type CheckoutStep } from "./checkout-failure";
import { tokenBalanceTextOf, tokenNeededTextOf } from "../value/ledger";
import { EvmChainRefusedError, EvmFundsShortError, sendEvmPayment } from "./evm-wallet";
import { EXTERNAL_PAY_TOKEN_ICONS, PayTokenPicker, PayingFrom } from "./external-pay-tokens";
import { purchaseSummary, shopRefusalOf, type ShopGameRef, cancelCheckoutLabel } from "./fragment-payment";
import type { PaymentInFlight } from "./payment-in-flight";
import type { DirectPurchaseTarget } from "./fragments-route";
import { PrivyWallets, usePrivyCheckout } from "./privy-wallet";

interface EvmCheckoutProps {
  readonly game: ShopGameRef;
  readonly privyAppId: string;
  readonly chainId: AllowedEvmPaymentChainId;
  readonly tokens: readonly OfferedPayToken[];
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

const EvmCheckout = (props: EvmCheckoutProps) => (
  <PrivyWallets appId={props.privyAppId} chain="ethereum">
    <EvmPayment {...props} />
  </PrivyWallets>
);

const EvmPayment = ({ game, chainId, tokens, fragments, target, onPaid, onCancel }: EvmCheckoutProps) => {
  const [stage, setStage] = useState<"idle" | "sending">("idle");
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

  return (
    <AppPanel icon="brand-eth" title={FRAGMENTS_PAGE_WORDS.evmHeading(isTestnet)}>
      <div className="flex flex-col gap-3" data-evm-checkout>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(summary.cents)} label={summary.label} />
        {wallet && (
          <PayingFrom
            wallet={wallet.meta.name}
            address={wallet.address}
            disabled={stage !== "idle"}
            onChange={changeWallet}
          />
        )}
        <PayTokenPicker
          tokens={tokens}
          chosenKey={token.key}
          disabled={stage !== "idle"}
          iconOf={({ key }) => EXTERNAL_PAY_TOKEN_ICONS[key]}
          onChoose={setToken}
        />
        {chainRefused && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.evmWrongChain(isTestnet)} />}
        {shortfall && <AppNotice tone="warn" line={shortfallLine(shortfall)} />}
        {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
        {failure && !refusal && <CheckoutFailure step={failure.step} error={failure.error} retry={press} />}
        <div className="flex flex-wrap gap-2">
          <AppButton
            kind="primary"
            size="lg"
            icon={EXTERNAL_PAY_TOKEN_ICONS[token.key]}
            data-external-pay={token.key}
            disabled={stage !== "idle"}
            busy={stage === "sending" ? WALLET_WORDS.checkWallet : undefined}
            onClick={press}
          >
            {FRAGMENTS_PAGE_WORDS.payIn(summary.cents, token.symbol)}
          </AppButton>
          <AppButton kind="quiet" onClick={onCancel}>
            {cancelCheckoutLabel(target)}
          </AppButton>
        </div>
      </div>
    </AppPanel>
  );
};

const shortfallLine = ({ short, symbol, decimals, needed, held }: EvmFundsShortError["shortfall"]) => {
  const neededText = tokenNeededTextOf(needed, decimals);
  const heldText = tokenBalanceTextOf(held, decimals);
  return short === "payment"
    ? FRAGMENTS_PAGE_WORDS.evmPaymentShort(symbol, neededText, heldText)
    : FRAGMENTS_PAGE_WORDS.evmFeeShort(neededText, heldText);
};

export default EvmCheckout;
