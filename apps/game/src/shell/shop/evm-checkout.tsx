import { useEffect, useState } from "react";
import type { OfferedPayToken } from "@realms-world/identity";
import { isTestnetEvmPaymentChain, type AllowedEvmPaymentChainId } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { AppButton, AppFigure, AppNotice, AppPanel } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";

import {
  discoverEip6963Providers,
  EvmChainRefusedError,
  EvmContractWalletEthError,
  sendEvmPayment,
  type Eip6963ProviderDetail,
} from "./evm-wallet";
import { EXTERNAL_PAY_TOKEN_ICONS, ExternalPayTokens } from "./external-pay-tokens";
import { purchaseSummary, shopRefusalOf, type SentPayment, type ShopGameRef } from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";

interface EvmCheckoutProps {
  readonly game: ShopGameRef;
  readonly chainId: AllowedEvmPaymentChainId;
  readonly tokens: readonly OfferedPayToken[];
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget;
  readonly onPaid: (payment: SentPayment) => void;
  readonly onCancel: () => void;
}

const EvmCheckout = ({ game, chainId, tokens, fragments, target, onPaid, onCancel }: EvmCheckoutProps) => {
  const [providers, setProviders] = useState<Eip6963ProviderDetail[] | null>(null);
  const [chosenUuid, setChosenUuid] = useState<string | null>(null);
  const [stage, setStage] = useState<"idle" | "sending" | "verifying">("idle");
  const [chainRefused, setChainRefused] = useState(false);
  const [contractWallet, setContractWallet] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let active = true;
    void discoverEip6963Providers().then((found) => {
      if (!active) return;
      setProviders(found);
      if (found[0]) setChosenUuid(found[0].info.uuid);
    });
    return () => {
      active = false;
    };
  }, []);

  const selected = providers?.find(({ info }) => info.uuid === chosenUuid) ?? providers?.[0] ?? null;
  const [token, setToken] = useState<OfferedPayToken>(tokens[0]!);
  const summary = purchaseSummary(fragments, target);
  const refusal = shopRefusalOf(error);

  const pay = async () => {
    if (!selected || stage !== "idle") return;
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
      const hash = await sendEvmPayment(selected.provider, {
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

  const isTestnet = isTestnetEvmPaymentChain(chainId);

  return (
    <AppPanel icon="brand-eth" title={FRAGMENTS_PAGE_WORDS.evmHeading(isTestnet)}>
      <div className="flex flex-col gap-3" data-evm-checkout>
        <AppFigure tone="gold" value={FRAGMENTS_PAGE_WORDS.price(summary.cents)} label={summary.label} />
        {providers !== null && providers.length === 0 && (
          <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.evmNoWallet} />
        )}
        {providers !== null && providers.length > 0 && (
          <div className="flex flex-col gap-2" data-evm-wallets>
            <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.evmChooseWallet}</span>
            <div className="grid grid-cols-2 gap-2">
              {providers.map(({ info }) => (
                <button
                  key={info.uuid}
                  type="button"
                  className="app-choice shop-rail-wallet"
                  aria-pressed={selected?.info.uuid === info.uuid}
                  onClick={() => setChosenUuid(info.uuid)}
                >
                  {info.icon && <img src={info.icon} alt="" width={20} height={20} />}
                  <span>{info.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <ExternalPayTokens tokens={tokens} chosen={token} disabled={stage !== "idle"} onChoose={setToken} />
        {chainRefused && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.evmWrongChain(isTestnet)} />}
        {contractWallet && <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.evmContractWalletEth} />}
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
                ? FRAGMENTS_PAGE_WORDS.evmSending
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

export default EvmCheckout;
