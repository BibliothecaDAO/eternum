import type { FragmentPayment } from "@realms-world/identity";
import { IdentityRequestError } from "@realms-world/identity";
import { layerswapSourcesOf } from "@realms-world/chain";
import { type ReactNode, useEffect, useState } from "react";
import { useParams } from "react-router-dom";

import { DeliveryWindow } from "@/launcher/shop/pay/delivery-window";
import { OtherTokensWindow, type OtherTokensWindowProps } from "@/launcher/shop/pay/other-wallet-window";
import { RefusedWindow } from "@/launcher/shop/pay/refused-window";
import { WalletsWindow } from "@/launcher/shop/pay/wallets-window";
import { BesideTheCounter, PaySeat } from "@/launcher/shop/pay-seat";
import { PlacePage } from "@/launcher/place-page";
import { identityClient } from "@/hooks/context/identity-session";
import { words } from "@/ui/design-system/kit/words";

import { PageAddress } from "../frame/page-address";
import { LostPage } from "@/launcher/windows/lost-page";
import { purchaseSummary } from "../shop/fragment-payment";
import type { DirectPurchaseTarget } from "../shop/fragments-route";
import type { PaymentInFlight } from "../shop/payment-in-flight";
import type { WalletPayOption, WalletPayView } from "../shop/use-wallet-pay";
import { usePayer } from "../value/use-payer";
import { LAB_PAYMENT_METHODS, LAB_QUEST_BONUS } from "./app-lab-fixtures";

const noop = () => undefined;

const LAB_EVM_WALLET = { name: "Rabby Wallet", address: "0xbbe30497bff3c3ecaf0291635142fdc04d4943bc" };
const LAB_SOLANA_WALLET = { name: "Solflare", address: "9JKLWyKA3FrTae4wRcaSK6TDu8n1GNdhJSjpBAPrcpNQ" };

const LAB_EVM_OPTIONS: readonly WalletPayOption[] = [
  { key: "BASE_MAINNET:USDC", network: "BASE_MAINNET", token: "USDC", held: "12.40", gasless: true },
  { key: "ARBITRUM_MAINNET:USDC", network: "ARBITRUM_MAINNET", token: "USDC", held: "31.50", gasless: true },
  { key: "BSC_MAINNET:USDT", network: "BSC_MAINNET", token: "USDT", held: "25.00", gasless: false },
  { key: "ETHEREUM_MAINNET:ETH", network: "ETHEREUM_MAINNET", token: "ETH", held: "0.0123", gasless: false },
  { key: "ETHEREUM_MAINNET:LORDS", network: "ETHEREUM_MAINNET", token: "LORDS", held: "1,200", gasless: false },
];
const LAB_SOLANA_OPTIONS: readonly WalletPayOption[] = [
  { key: "SOLANA_MAINNET:USDC", network: "SOLANA_MAINNET", token: "USDC", held: "8.00", gasless: false },
  { key: "SOLANA_MAINNET:SOL", network: "SOLANA_MAINNET", token: "SOL", held: "0.21", gasless: false },
];

const LAB_EVERY_EVM_OPTION: readonly WalletPayOption[] = layerswapSourcesOf("evm").map(({ network, token }) => ({
  key: `${network}:${token}`,
  network,
  token,
  held: "1,301.48",
  gasless: token === "USDC",
}));

const picking = (
  options: readonly WalletPayOption[],
  more: Partial<Extract<WalletPayView, { kind: "pick" }>> = {},
): WalletPayView => ({ kind: "pick", options, chosen: options[0]!.key, sending: false, problem: null, ...more });

const LAB_PICKS = {
  pick: { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS) },
  "pick-every": { wallet: LAB_EVM_WALLET, view: picking(LAB_EVERY_EVM_OPTION) },
  "pick-one": { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS.slice(3, 4)) },
  "pick-solana": { wallet: LAB_SOLANA_WALLET, view: picking(LAB_SOLANA_OPTIONS) },
  sending: { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS, { sending: true }) },
  reading: { wallet: LAB_EVM_WALLET, view: { kind: "reading" } },
  nothing: { wallet: LAB_EVM_WALLET, view: { kind: "nothing" } },
  "read-failed": { wallet: LAB_EVM_WALLET, view: { kind: "readFailed" } },
  "price-failed": { wallet: LAB_EVM_WALLET, view: picking(LAB_EVM_OPTIONS, { problem: { kind: "priceFailed" } }) },
  "switch-chain": {
    wallet: LAB_EVM_WALLET,
    view: picking(LAB_EVM_OPTIONS, { chosen: "BSC_MAINNET:USDT", problem: { kind: "switchChain" } }),
  },
} satisfies Record<string, { wallet: OtherTokensWindowProps["wallet"]; view: WalletPayView }>;

const PACK: DirectPurchaseTarget = { kind: "pack", packId: "Welcome" };
const paid = (over: Partial<PaymentInFlight> = {}): PaymentInFlight => ({
  quoteId: "lab-delivery",
  rail: "evm",
  fragments: 0,
  target: PACK,
  owner: null,
  nonce: null,
  hash: null,
  expiresAt: null,
  at: 0,
  ...over,
});

interface LabDelivery {
  payment: PaymentInFlight;
  answer: () => Promise<FragmentPayment>;
}

const LAB_DELIVERIES = {
  asking: {
    payment: paid({ rail: "starknet", nonce: "1" }),
    answer: async () => ({ state: "awaiting" }),
  },
  confirming: {
    payment: paid(),
    answer: async () => ({ state: "delivering", progress: { confirmations: 9, needed: 12 } }),
  },
  delivering: { payment: paid(), answer: async () => ({ state: "delivering" }) },
  delivered: { payment: paid(), answer: async () => ({ state: "delivered" }) },
  "delivered-fragments": {
    payment: paid({ fragments: 1_000, target: undefined }),
    answer: async () => ({ state: "delivered", fragments: 1_000 }),
  },
  gift: {
    payment: paid({ target: { kind: "seal", gift: true } }),
    answer: async () => {
      const { gifts } = await identityClient.giftedSealCodes();
      return { state: "delivered", giftEventId: gifts[0]?.eventId };
    },
  },
  expired: {
    payment: paid(),
    answer: async () => {
      throw new IdentityRequestError(410, "quote_expired");
    },
  },
  unread: {
    payment: paid(),
    answer: async () => {
      throw new IdentityRequestError(503, "unavailable");
    },
  },
} satisfies Record<string, LabDelivery>;

const LabDeliveryState = ({ payment, answer }: LabDelivery) => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { fragmentQuoteStatus, externalQuoteStatus } = identityClient;
    Object.assign(identityClient, { fragmentQuoteStatus: answer, externalQuoteStatus: answer });
    setReady(true);
    return () => void Object.assign(identityClient, { fragmentQuoteStatus, externalQuoteStatus });
  }, [answer]);
  if (!ready) return null;
  return (
    <DeliveryWindow
      inFlight={payment}
      questBonusPercent={LAB_QUEST_BONUS.full}
      onSettled={noop}
      onAgain={noop}
      onClose={noop}
    />
  );
};

const LabPick = ({ wallet, view }: Pick<OtherTokensWindowProps, "wallet" | "view">) => {
  const [chosen, choose] = useState<string | null>(null);
  return (
    <OtherTokensWindow
      cents={purchaseSummary(PACK).cents}
      wallet={wallet}
      view={view.kind === "pick" && chosen ? { ...view, chosen } : view}
      onChoose={choose}
      onPay={noop}
      onRetry={noop}
      onSwitch={noop}
      onClose={noop}
    />
  );
};

const LabWallets = () => <WalletsWindow methods={LAB_PAYMENT_METHODS} payer={usePayer()} pick={noop} onClose={noop} />;

const LabDeclined = () => (
  <RefusedWindow
    title={purchaseSummary(PACK).label}
    line={words.fragmentsPage.walletPay.declined}
    again={noop}
    onClose={noop}
  />
);

const LAB_OWN_WINDOWS = { wallets: <LabWallets />, declined: <LabDeclined /> };

export type LabPayState = keyof typeof LAB_OWN_WINDOWS | keyof typeof LAB_PICKS | keyof typeof LAB_DELIVERIES;

const stateOf = <States extends object>(states: States, state: string): States[keyof States] | null =>
  Object.hasOwn(states, state) ? states[state as keyof States] : null;

const windowOf = (state: string): ReactNode => {
  const pick = stateOf(LAB_PICKS, state);
  if (pick) return <LabPick {...pick} />;
  const delivery = stateOf(LAB_DELIVERIES, state);
  return delivery ? <LabDeliveryState {...delivery} /> : stateOf(LAB_OWN_WINDOWS, state);
};

export const LabPay = () => {
  const { state = "" } = useParams();
  const shown = windowOf(state);
  if (!shown) return <LostPage />;
  return (
    <PageAddress.Provider value="/shop">
      <PlacePage name="shop" />
      <BesideTheCounter>
        <PaySeat order={state === "delivered-fragments" ? 1_000 : PACK} questBonusPercent={LAB_QUEST_BONUS.full}>
          {shown}
        </PaySeat>
      </BesideTheCounter>
    </PageAddress.Provider>
  );
};
