import type { ShopPaymentMethods } from "@realms-world/identity";

import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { purchaseSummary, type ShopGameRef } from "@/shell/shop/fragment-payment";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { PAY_TOKEN_MARKS, WALLET_PAY_CHAIN_MARKS } from "@/shell/shop/pay-marks";
import type { PaymentInFlight } from "@/shell/shop/payment-in-flight";
import { type OtherWallet, type OtherWalletChains, PrivyWallets, usePayingWallet } from "@/shell/shop/privy-wallet";
import {
  useWalletPay,
  type WalletPayOption,
  type WalletPayProblem,
  type WalletPayView,
} from "@/shell/shop/use-wallet-pay";
import { button, loadingRows, notice } from "@/three/ui/ui-kit";
import { column, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "../../windows/failure-text";
import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";
import { shopBanner } from "../shop-banner";
import { RefusedWindow } from "./refused-window";
import { payingFrom, tokenRow } from "./token-row";

interface OtherWalletWindowProps {
  chain: "ethereum" | "solana";
  game: ShopGameRef;
  methods: ShopPaymentMethods;
  order: ShopOrder;
  onPaid: (payment: PaymentInFlight) => void;
  onSwitch: () => void;
  onClose: () => void;
}

export const OtherWalletWindow = (props: OtherWalletWindowProps) => {
  const { chain, methods } = props;
  if (!methods.layerswap) return null;
  const chains = { ethereum: chain === "ethereum", solana: chain === "solana" };
  const { privyAppId } = methods.layerswap;
  return (
    <PrivyWallets appId={privyAppId} chains={chains}>
      <PayingWallet {...props} appId={privyAppId} chains={chains} />
    </PrivyWallets>
  );
};

const PayingWallet = ({
  appId,
  chains,
  ...props
}: OtherWalletWindowProps & { appId: string; chains: OtherWalletChains }) => {
  const { wallet, pick, picking } = usePayingWallet(appId, chains);
  const stepAside = useHudLayout() === "desktop" && picking;
  if (wallet)
    return <WalletPays key={wallet.address} {...props} wallet={wallet} onSwitch={pick} stepAside={stepAside} />;
  return stepAside ? null : <ConnectWindow connect={pick} onSwitch={props.onSwitch} onClose={props.onClose} />;
};

const ConnectWindow = ({
  connect,
  onSwitch,
  onClose,
}: {
  connect: () => void;
  onSwitch: () => void;
  onClose: () => void;
}) => {
  useSmallWindow(
    smallWindow({
      banner: shopBanner(),
      title: words.fragmentsPage.connectWalletHeading,
      close: onClose,
      body: () => [
        button(words.fragmentsPage.chooseWallet, connect, { kind: "send", size: "large" }),
        button(words.fragmentsPage.walletPay.switchWallet, onSwitch, { size: "large" }),
      ],
    }),
  );
  return null;
};

const WalletPays = ({
  wallet,
  stepAside,
  methods,
  game,
  order,
  onPaid,
  onSwitch,
  onClose,
}: OtherWalletWindowProps & { wallet: OtherWallet; stepAside: boolean }) => {
  const pay = useWalletPay({ wallet, game, directEvm: methods.evm ?? undefined, order, onPaid });
  if (stepAside) return null;
  const { cents, label } = purchaseSummary(order);
  const { view } = pay;
  if (view.kind === "pick" && view.problem?.kind === "declined")
    return (
      <RefusedWindow
        title={label}
        line={words.fragmentsPage.walletPay.declined}
        again={pay.press}
        other={{ word: words.fragmentsPage.walletPay.pick, press: () => pay.choose(view.chosen) }}
        onClose={onClose}
      />
    );
  return (
    <OtherTokensWindow
      cents={cents}
      wallet={{ name: wallet.meta.name, address: wallet.address }}
      view={view}
      onChoose={pay.choose}
      onPay={pay.press}
      onRetry={pay.readAgain}
      onSwitch={onSwitch}
      onClose={onClose}
    />
  );
};

export interface OtherTokensWindowProps {
  cents: number;
  wallet: { name: string; address: string };
  view: WalletPayView;
  onChoose: (key: string) => void;
  onPay: () => void;
  onRetry: () => void;
  onSwitch: () => void;
  onClose: () => void;
}

export const OtherTokensWindow = (props: OtherTokensWindowProps) => {
  const { wallet, view, onSwitch, onClose } = props;
  const isSending = view.kind === "pick" && view.sending;
  useSmallWindow(
    smallWindow({
      banner: shopBanner(),
      title: words.fragmentsPage.walletPay.pick,
      close: onClose,
      body: () => [payingFrom(wallet.name, wallet.address, isSending ? null : onSwitch), ...viewNodes(props)],
      actions: view.kind === "pick" ? [payButton(props, view.sending)] : undefined,
    }),
  );
  return null;
};

const payButton = ({ cents, onPay }: OtherTokensWindowProps, isSending: boolean): UiNode =>
  button(words.fragmentsPage.pay(cents), onPay, {
    kind: "send",
    size: "large",
    busy: isSending ? words.wallet.checkWallet : undefined,
  });

const viewNodes = ({ view, cents, onChoose, onPay, onRetry, onSwitch }: OtherTokensWindowProps): UiChildren => {
  switch (view.kind) {
    case "reading":
      return [loadingRows(words.fragmentsPage.walletPending, 2)];
    case "readFailed":
      return [failed(words.fragmentsPage.walletPay.readFailed, onRetry)];
    case "nothing":
      return [
        failureText(words.fragmentsPage.walletPay.nothingPayable(cents)),
        button(words.fragmentsPage.walletPay.switchWallet, onSwitch, { kind: "send", size: "large" }),
      ];
    case "notice":
      return [notice({ tint: "warn", line: view.line, urgent: true })];
    case "pick": {
      const chosen = view.options.find(({ key }) => key === view.chosen) ?? view.options[0]!;
      return [
        column(
          view.options.map((option) => optionRow(option, option === chosen, view.sending, () => onChoose(option.key))),
        ),
        view.problem && problemNode(view.problem, chainOf(chosen), onPay),
      ];
    }
  }
};

const chainOf = ({ network }: WalletPayOption): string => words.fragmentsPage.walletPay.chains[network];

const optionRow = (option: WalletPayOption, chosen: boolean, disabled: boolean, choose: () => void): UiNode =>
  tokenRow({
    key: option.key,
    icon: PAY_TOKEN_MARKS[option.token],
    chain: WALLET_PAY_CHAIN_MARKS[option.network],
    title: words.fragmentsPage.walletPay.token(option.token, chainOf(option)),
    detail: [words.fragmentsPage.walletPay.balance(option.held), option.gasless && words.fragmentsPage.walletPay.noFee]
      .filter(Boolean)
      .join(" · "),
    chosen,
    disabled,
    choose,
  });

const failed = (line: string, retry: () => void): UiNode =>
  notice({ tint: "bad", line, action: button(words.tryAgain, retry), urgent: true });

const problemNode = (problem: WalletPayProblem, chain: string, retry: () => void): UiNode => {
  switch (problem.kind) {
    case "priceFailed":
      return failed(words.fragmentsPage.walletPay.priceFailed, retry);
    case "walletFailed":
      return failed(words.fragmentsPage.checkoutFailed.wallet, retry);
    case "declined":
      return notice({ tint: "warn", line: words.fragmentsPage.walletPay.declined, urgent: true });
    case "switchChain":
      return notice({ tint: "warn", line: words.fragmentsPage.walletPay.switchChain(chain), urgent: true });
    case "notice":
      return notice({ tint: "warn", line: problem.line, urgent: true });
  }
};
