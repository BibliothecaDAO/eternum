import { useEffect, useState } from "react";
import type { OfferedPayToken } from "@realms-world/identity";
import { isTestnetSolanaPaymentCluster, type AllowedSolanaPaymentCluster } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";

import { EXTERNAL_PAY_TOKEN_ICONS, ExternalPayTokens } from "./external-pay-tokens";
import { purchaseSummary, shopRefusalOf, type SentPayment, type ShopGameRef } from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";
import { discoverSolanaWallets, sendSolanaPayment, type SolanaStandardWallet } from "./solana-wallet";

interface SolanaCheckoutProps {
  readonly game: ShopGameRef;
  readonly cluster: AllowedSolanaPaymentCluster;
  readonly tokens: readonly OfferedPayToken[];
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: SentPayment) => void;
  readonly onCancel: () => void;
}

const SolanaCheckout = ({ game, cluster, tokens, fragments, target, onPaid, onCancel }: SolanaCheckoutProps) => {
  const [wallets, setWallets] = useState<SolanaStandardWallet[] | null>(null);
  const [chosenName, setChosenName] = useState<string | null>(null);
  const [stage, setStage] = useState<"idle" | "sending" | "verifying">("idle");
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let active = true;
    void discoverSolanaWallets().then((found) => {
      if (!active) return;
      setWallets(found);
      if (found[0]) setChosenName(found[0].name);
    });
    return () => {
      active = false;
    };
  }, []);

  const selected = wallets?.find(({ name }) => name === chosenName) ?? wallets?.[0] ?? null;
  const [token, setToken] = useState<OfferedPayToken>(tokens[0]!);
  const summary = purchaseSummary(fragments, target);
  const refusal = shopRefusalOf(error);

  const pay = async () => {
    if (!selected || stage !== "idle") return;
    setError(null);
    setStage("sending");
    try {
      const connected = await selected.features["standard:connect"]!.connect();
      const account = connected.accounts[0] ?? selected.accounts[0];
      if (!account) throw new Error("No Solana account connected");
      const { quote } = await identityClient.quoteExternalPayment(
        target
          ? { chainId: game.chainId, gameId: game.gameId, target, rail: "solana", token: token.key }
          : { chainId: game.chainId, gameId: game.gameId, fragments, rail: "solana", token: token.key },
      );
      if (!quote.memo || !quote.recentBlockhash) {
        throw new Error("Solana quote missing memo or recentBlockhash");
      }
      const signature = await sendSolanaPayment(selected, account, cluster, {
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

  return (
    <AppPanel icon="brand-sol" title={FRAGMENTS_PAGE_WORDS.solanaHeading(isTestnetSolanaPaymentCluster(cluster))}>
      <div className="flex flex-col gap-3" data-solana-checkout>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(summary.cents)} label={summary.label} />
        {wallets !== null && wallets.length === 0 && (
          <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.solanaNoWallet} />
        )}
        {wallets !== null && wallets.length > 0 && (
          <div className="flex flex-col gap-2" data-solana-wallets>
            <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.solanaChooseWallet}</span>
            <div className="grid grid-cols-2 gap-2">
              {wallets.map((wallet) => (
                <button
                  key={wallet.name}
                  type="button"
                  className="app-choice shop-rail-wallet"
                  aria-pressed={selected?.name === wallet.name}
                  onClick={() => setChosenName(wallet.name)}
                >
                  {wallet.icon && <img src={wallet.icon} alt="" width={20} height={20} />}
                  <span>{wallet.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <ExternalPayTokens tokens={tokens} chosen={token} disabled={stage !== "idle"} onChoose={setToken} />
        {refusal && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.refused[refusal]} />}
        {error !== null && !refusal && <ServiceFailure service="season" error={error} retry={() => void pay()} />}
        <div className="flex flex-wrap gap-2">
          <AppButton
            kind="primary"
            size="lg"
            icon={EXTERNAL_PAY_TOKEN_ICONS[token.key]}
            data-external-pay={token.key}
            disabled={!selected || stage !== "idle"}
            busy={
              stage === "sending"
                ? FRAGMENTS_PAGE_WORDS.solanaSending
                : stage === "verifying"
                  ? FRAGMENTS_PAGE_WORDS.externalVerifying
                  : undefined
            }
            onClick={() => void pay()}
          >
            {FRAGMENTS_PAGE_WORDS.payIn(summary.cents, token.symbol)}
          </AppButton>
          <AppButton kind="quiet" disabled={stage !== "idle"} onClick={onCancel}>
            {FRAGMENTS_PAGE_WORDS.cancelCheckout}
          </AppButton>
        </div>
      </div>
    </AppPanel>
  );
};

export default SolanaCheckout;
