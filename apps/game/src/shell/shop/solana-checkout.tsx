import { useState } from "react";
import type { BaseConnectedSolanaWallet } from "@privy-io/react-auth";
import type { OfferedPayToken } from "@realms-world/identity";
import { isTestnetSolanaPaymentCluster, type AllowedSolanaPaymentCluster } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { FRAGMENTS_PAGE_WORDS, WALLET_WORDS } from "@/ui/design-system/kit/words";

import { CheckoutFailure, type CheckoutStep } from "./checkout-failure";
import { EXTERNAL_PAY_TOKEN_ICONS, PayTokenPicker, PayingFrom } from "./external-pay-tokens";
import { purchaseSummary, shopRefusalOf, type ShopGameRef, cancelCheckoutLabel } from "./fragment-payment";
import type { PaymentInFlight } from "./payment-in-flight";
import type { DirectPurchaseTarget } from "./fragments-route";
import { sendSolanaPayment } from "./solana-wallet";
import { WALLET_FAMILY_MARKS } from "./payment-method-marks";

interface SolanaPaymentProps {
  readonly wallet: BaseConnectedSolanaWallet;
  readonly onChangeWallet: () => void;
  readonly game: ShopGameRef;
  readonly cluster: AllowedSolanaPaymentCluster;
  readonly tokens: readonly OfferedPayToken[];
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

export const SolanaPayment = ({
  wallet,
  onChangeWallet,
  game,
  cluster,
  tokens,
  fragments,
  target,
  onPaid,
  onCancel,
}: SolanaPaymentProps) => {
  const [stage, setStage] = useState<"idle" | "sending">("idle");
  const [failure, setFailure] = useState<{ step: CheckoutStep; error: unknown } | null>(null);

  const [token, setToken] = useState<OfferedPayToken>(tokens[0]!);
  const summary = purchaseSummary(fragments, target);
  const refusal = shopRefusalOf(failure?.error);

  const askQuote = () =>
    identityClient.quoteExternalPayment(
      target
        ? { chainId: game.chainId, gameId: game.gameId, target, rail: "solana", token: token.key }
        : { chainId: game.chainId, gameId: game.gameId, fragments, rail: "solana", token: token.key },
    );

  const pay = async (payer: BaseConnectedSolanaWallet, quoting: ReturnType<typeof askQuote>) => {
    if (stage !== "idle") return;
    setFailure(null);
    setStage("sending");
    let step: CheckoutStep = "price";
    try {
      const { quote } = await quoting;
      if (!quote.memo || !quote.recentBlockhash) {
        throw new Error("Solana quote missing memo or recentBlockhash");
      }
      step = "wallet";
      const signature = await sendSolanaPayment(payer.provider, cluster, {
        token: quote.token,
        treasury: quote.treasury,
        amount: BigInt(quote.units),
        quoteId: quote.memo,
        recentBlockhash: quote.recentBlockhash,
      });
      onPaid({
        quoteId: quote.id,
        rail: "solana",
        fragments: target ? 0 : fragments,
        ...(target ? { target } : {}),
        owner: null,
        nonce: null,
        hash: signature,
        expiresAt: quote.expiresAt,
        at: Date.now(),
      });
    } catch (caught) {
      setFailure({ step, error: caught });
      setStage("idle");
    }
  };

  const press = () => void pay(wallet, askQuote());

  return (
    <AppPanel
      icon={WALLET_FAMILY_MARKS.solana}
      title={FRAGMENTS_PAGE_WORDS.solanaHeading(isTestnetSolanaPaymentCluster(cluster))}
    >
      <div className="flex flex-col gap-3" data-solana-checkout>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(summary.cents)} label={summary.label} />
        <PayingFrom
          wallet={wallet.meta.name}
          address={wallet.address}
          disabled={stage !== "idle"}
          onChange={onChangeWallet}
        />
        <PayTokenPicker
          tokens={tokens}
          chosenKey={token.key}
          disabled={stage !== "idle"}
          iconOf={({ key }) => EXTERNAL_PAY_TOKEN_ICONS[key]}
          onChoose={setToken}
        />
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
