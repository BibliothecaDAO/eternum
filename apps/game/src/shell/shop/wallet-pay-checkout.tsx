import { useState } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IdentityRequestError,
  type LayerswapQuote,
  type WalletPurchase,
  type WalletSource,
} from "@realms-world/identity";
import type { AllowedEvmPaymentChainId, LayerswapWalletFamily } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";
import { words } from "@/ui/design-system/kit/words";

import { tokenBalanceTextOf } from "../value/ledger";
import { evmShortfallLine } from "./checkout-failure";
import { EvmChainRefusedError, EvmFundsShortError, sendEvmPayment } from "./evm-wallet";
import { purchaseSummary, shopRefusalOf, type ShopGameRef } from "./fragment-payment";
import { orderFields, paidOrderOf, type ShopOrder } from "./fragments-route";
import { sendLayerswapEvmDeposit, sendLayerswapSolanaDeposit } from "./layerswap-deposit";
import type { CheckoutStage, PaymentInFlight } from "./payment-in-flight";
import type { OtherWallet } from "./privy-wallet";
import { WalletPayPanel, type WalletPayOption, type WalletPayProblem, type WalletPayView } from "./wallet-pay-panel";

const SOURCES_STALE_MS = 30_000;

interface DirectEvmRail {
  readonly chainId: AllowedEvmPaymentChainId;
}

interface WalletPayCheckoutProps {
  readonly wallet: OtherWallet;
  readonly onChangeWallet: () => void;
  readonly game: ShopGameRef;
  readonly checkout: CheckoutStage;
  readonly directEvm?: DirectEvmRail | undefined;
  readonly order: ShopOrder;
  readonly onPaid: (payment: PaymentInFlight) => void;
  readonly onCancel: () => void;
}

interface ListedSource extends WalletPayOption {
  readonly source: WalletSource;
}

type SourceList =
  | { readonly kind: "readFailed" }
  | { readonly kind: "nothing" }
  | { readonly kind: "notice"; readonly line: string }
  | { readonly kind: "listed"; readonly sources: readonly ListedSource[] };

const walletFamilyOf = (wallet: Pick<OtherWallet, "type">): LayerswapWalletFamily =>
  wallet.type === "ethereum" ? "evm" : "solana";

export const WalletPayCheckout = (props: WalletPayCheckoutProps) => {
  const pay = useWalletPay(props);
  const summary = purchaseSummary(props.order);
  return (
    <WalletPayPanel
      cents={summary.cents}
      label={summary.label}
      wallet={{ name: props.wallet.meta.name, address: props.wallet.address }}
      view={pay.view}
      onChoose={pay.choose}
      onPay={pay.press}
      onRetry={pay.readAgain}
      onSwitchWallet={props.onChangeWallet}
      onCancel={props.onCancel}
    />
  );
};

const useWalletPay = ({ wallet, game, order, directEvm, onPaid, checkout }: WalletPayCheckoutProps) => {
  const { stage, setStage } = checkout;
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState<string | null>(null);
  const [problem, setProblem] = useState<WalletPayProblem | null>(null);
  const purchase = walletPurchaseOf(game, order, wallet);
  const list = useWalletSources(game, order, wallet);

  const readAgain = () => {
    setChosen(null);
    void queryClient.resetQueries({ queryKey: walletSourcesKey(purchase) });
  };

  const sources = list?.kind === "listed" ? list.sources : [];
  const picked = sources.find((listed) => listed.key === chosen) ?? sources[0];

  const pay = async (listed: ListedSource) => {
    if (stage !== "idle") return;
    setProblem(null);
    setStage("sending");
    const reached: PayStep = { step: "price" };
    try {
      onPaid(await payFrom(wallet, listed.source, purchase, { game, order, directEvm }, reached));
    } catch (caught) {
      setStage("idle");
      if (isWalletShort(caught)) readAgain();
      else setProblem(problemOf(caught, listed, reached.step));
    }
  };

  const choose = (key: string) => {
    setProblem(null);
    setChosen(key);
  };
  const press = () => void (picked && pay(picked));
  const view = viewOf(list, picked, stage === "sending", problem);
  return { view, choose, press, readAgain };
};

const walletPurchaseOf = (
  game: ShopGameRef,
  order: ShopOrder,
  wallet: Pick<OtherWallet, "type" | "address">,
): WalletPurchase => ({
  chainId: game.chainId,
  gameId: game.gameId,
  family: walletFamilyOf(wallet),
  sourceAddress: wallet.address,
  ...orderFields(order),
});

const walletSourcesKey = (purchase: WalletPurchase | null) => ["walletSources", purchase];

export const useWalletSources = (
  game: ShopGameRef,
  order: ShopOrder,
  wallet: Pick<OtherWallet, "type" | "address"> | undefined,
): SourceList | undefined => {
  const purchase = wallet ? walletPurchaseOf(game, order, wallet) : null;
  return useQuery({
    queryKey: walletSourcesKey(purchase),
    queryFn: purchase ? () => readSourceList(purchase) : skipToken,
    staleTime: SOURCES_STALE_MS,
    gcTime: 0,
    refetchOnWindowFocus: false,
  }).data;
};

const readSourceList = async (purchase: WalletPurchase): Promise<SourceList> => {
  try {
    const sources = await identityClient.walletSources(purchase);
    return sources.length === 0 ? { kind: "nothing" } : { kind: "listed", sources: sources.map(listedSourceOf) };
  } catch (error) {
    const refusal = shopRefusalOf(error);
    if (refusal) return { kind: "notice", line: words.fragmentsPage.refused[refusal] };
    console.error("wallet_sources_unread", error);
    return { kind: "readFailed" };
  }
};

const listedSourceOf = (source: WalletSource): ListedSource => ({
  key: `${source.rail}:${source.network}:${source.token}`,
  network: source.network,
  token: source.token,
  held: tokenBalanceTextOf(BigInt(source.held), source.decimals),
  gasless: source.gasless,
  source,
});

const viewOf = (
  list: SourceList | undefined,
  picked: ListedSource | undefined,
  sending: boolean,
  problem: WalletPayProblem | null,
): WalletPayView => {
  if (!list) return { kind: "reading" };
  if (list.kind !== "listed" || !picked) return list.kind === "listed" ? { kind: "nothing" } : list;
  return { kind: "pick", options: list.sources, chosen: picked.key, sending, problem };
};

interface PayStep {
  step: "price" | "wallet";
}

interface DirectOrder {
  readonly game: ShopGameRef;
  readonly order: ShopOrder;
  readonly directEvm: DirectEvmRail | undefined;
}

const payFrom = async (
  wallet: OtherWallet,
  source: WalletSource,
  purchase: WalletPurchase,
  order: DirectOrder,
  reached: PayStep,
): Promise<PaymentInFlight> => {
  if (source.rail === "evm") return payDirectEvm(wallet, source.key, order, reached);
  const quote = await identityClient.quoteLayerswapPayment({
    ...purchase,
    source: { network: source.network, token: source.token },
  });
  reached.step = "wallet";
  await depositFrom(wallet, quote);
  return sentPaymentOf(quote.quote, walletFamilyOf(wallet), null, order.order);
};

const payDirectEvm = async (
  wallet: OtherWallet,
  token: Extract<WalletSource, { rail: "evm" }>["key"],
  { game, order, directEvm }: DirectOrder,
  reached: PayStep,
): Promise<PaymentInFlight> => {
  if (wallet.type !== "ethereum" || !directEvm)
    throw new Error("A direct Ethereum source was listed for no direct rail");
  const { quote } = await identityClient.quoteExternalPayment({
    chainId: game.chainId,
    gameId: game.gameId,
    ...orderFields(order),
    rail: "evm",
    token,
    networkChainId: directEvm.chainId,
  });
  if (quote.chainId !== directEvm.chainId)
    throw new Error(`EVM payment quote chainId ${quote.chainId} does not match configured chain ${directEvm.chainId}`);
  reached.step = "wallet";
  const hash = await sendEvmPayment(await wallet.getEthereumProvider(), { ...quote, chainId: directEvm.chainId });
  return sentPaymentOf(quote, "evm", hash, order);
};

const depositFrom = async (wallet: OtherWallet, quote: LayerswapQuote) =>
  wallet.type === "ethereum"
    ? sendLayerswapEvmDeposit(await wallet.getEthereumProvider(), quote.quote)
    : sendLayerswapSolanaDeposit(wallet.provider, quote.quote);

const sentPaymentOf = (
  quote: { readonly id: string; readonly expiresAt: number },
  rail: LayerswapWalletFamily,
  hash: string | null,
  order: ShopOrder,
): PaymentInFlight => ({
  quoteId: quote.id,
  rail,
  ...paidOrderOf(order),
  owner: null,
  nonce: null,
  hash,
  expiresAt: quote.expiresAt,
  at: Date.now(),
});

const isWalletShort = (error: unknown) => error instanceof IdentityRequestError && error.code === "wallet_short";

const WALLET_DECLINE_CODE = 4001;

const isWalletDecline = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  ((error as { code?: unknown }).code === WALLET_DECLINE_CODE ||
    (error as { name?: unknown }).name === "UserRejectedRequestError");

const problemOf = (error: unknown, listed: ListedSource, step: PayStep["step"]): WalletPayProblem => {
  const refusal = shopRefusalOf(error);
  if (refusal) return { kind: "notice", line: words.fragmentsPage.refused[refusal] };
  if (error instanceof EvmFundsShortError) return { kind: "notice", line: evmShortfallLine(error.shortfall) };
  if (error instanceof EvmChainRefusedError) return { kind: "switchChain" };
  if (isWalletDecline(error)) return { kind: "declined" };
  console.error("checkout_failed", { source: listed.key, step, error });
  return step === "price" ? { kind: "priceFailed" } : { kind: "walletFailed" };
};
