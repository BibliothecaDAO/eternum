import { useState } from "react";
import type { BaseConnectedSolanaWallet } from "@privy-io/react-auth";
import type { OfferedPayToken } from "@realms-world/identity";
import { isTestnetSolanaPaymentCluster, type AllowedSolanaPaymentCluster } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";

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
import { PrivyWallets, usePrivyCheckout } from "./privy-wallet";
import { sendSolanaPayment } from "./solana-wallet";

interface SolanaCheckoutProps {
  readonly game: ShopGameRef;
  readonly privyAppId: string;
  readonly cluster: AllowedSolanaPaymentCluster;
  readonly tokens: readonly OfferedPayToken[];
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: SentPayment) => void;
  readonly onCancel: () => void;
}

const SolanaCheckout = (props: SolanaCheckoutProps) => (
  <PrivyWallets appId={props.privyAppId} chain="solana">
    <SolanaPayment {...props} />
  </PrivyWallets>
);

const SolanaPayment = ({ game, cluster, tokens, fragments, target, onPaid, onCancel }: SolanaCheckoutProps) => {
  const [stage, setStage] = useState<"idle" | "sending" | "verifying">("idle");
  useReportPaymentBusy(stage !== "idle");
  const [error, setError] = useState<unknown>(null);

  const [token, setToken] = useState<OfferedPayToken>(tokens[0]!);
  const summary = purchaseSummary(fragments, target);
  const refusal = shopRefusalOf(error);

  const askQuote = () =>
    identityClient.quoteExternalPayment(
      target
        ? { chainId: game.chainId, gameId: game.gameId, target, rail: "solana", token: token.key }
        : { chainId: game.chainId, gameId: game.gameId, fragments, rail: "solana", token: token.key },
    );

  const pay = async (payer: BaseConnectedSolanaWallet, quoting: ReturnType<typeof askQuote>) => {
    if (stage !== "idle") return;
    setError(null);
    setStage("sending");
    try {
      const { quote } = await quoting;
      if (!quote.memo || !quote.recentBlockhash) {
        throw new Error("Solana quote missing memo or recentBlockhash");
      }
      const signature = await sendSolanaPayment(payer.provider, cluster, {
        token: quote.token,
        treasury: quote.treasury,
        amount: BigInt(quote.units),
        quoteId: quote.memo,
        recentBlockhash: quote.recentBlockhash,
      });
      onPaid({
        quoteId: quote.id,
        hash: signature,
        fragments: target ? 0 : fragments,
        ...(target ? { target } : {}),
        rail: "solana",
      });
      setStage("verifying");
      await identityClient.payExternalPayment(quote.id, signature).catch(() => {});
    } catch (caught) {
      setError(caught);
      setStage("idle");
    }
  };

  const { wallet, press, changeWallet } = usePrivyCheckout(
    "solana",
    askQuote,
    (connected, quoting) => void pay(connected, quoting),
  );

  return (
    <AppPanel icon="brand-sol" title={FRAGMENTS_PAGE_WORDS.solanaHeading(isTestnetSolanaPaymentCluster(cluster))}>
      <div className="flex flex-col gap-3" data-solana-checkout>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(summary.cents)} label={summary.label} />
        {wallet && (
          <PayingFrom
            wallet={wallet.meta.name}
            address={wallet.address}
            disabled={stage !== "idle"}
            onChange={changeWallet}
          />
        )}
        <ExternalPayTokens tokens={tokens} chosen={token} disabled={stage !== "idle"} onChoose={setToken} />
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
                ? FRAGMENTS_PAGE_WORDS.solanaSending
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

export default SolanaCheckout;
