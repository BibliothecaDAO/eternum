import type { WalletPayNetwork, WalletPayToken } from "@realms-world/chain";

import "./wallet-pay-panel.css";

import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppFigure, AppNotice, AppPanel, AppRow } from "@/ui/design-system/kit/app-elements";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { useMarksMoreBelow } from "@/ui/design-system/kit/more-below";
import { words } from "@/ui/design-system/kit/words";

import { PAY_TOKEN_MARKS, PayingFrom } from "./external-pay-tokens";

const WALLET_PAY_CHAIN_MARKS = {
  BASE_MAINNET: "brand-base",
  ARBITRUM_MAINNET: "brand-arbitrum",
  OPTIMISM_MAINNET: "brand-optimism",
  POLYGON_MAINNET: "brand-polygon",
  ETHEREUM_MAINNET: "brand-eth",
  BSC_MAINNET: "brand-bnb",
  SOLANA_MAINNET: "brand-sol",
  ETHEREUM_SEPOLIA: "brand-eth",
} as const satisfies Record<WalletPayNetwork, IconMeaning>;

export interface WalletPayOption {
  readonly key: string;
  readonly network: WalletPayNetwork;
  readonly token: WalletPayToken;
  readonly held: string;
  readonly gasless: boolean;
}

export type WalletPayProblem =
  | { readonly kind: "priceFailed" }
  | { readonly kind: "walletFailed" }
  | { readonly kind: "declined" }
  | { readonly kind: "switchChain" }
  | { readonly kind: "notice"; readonly line: string };

export type WalletPayView =
  | { readonly kind: "reading" }
  | { readonly kind: "readFailed" }
  | { readonly kind: "nothing" }
  | { readonly kind: "notice"; readonly line: string }
  | {
      readonly kind: "pick";
      readonly options: readonly WalletPayOption[];
      readonly chosen: string;
      readonly sending: boolean;
      readonly problem: WalletPayProblem | null;
    };

export interface WalletPayPanelProps {
  readonly cents: number;
  readonly label: string;
  readonly wallet: { readonly name: string; readonly address: string };
  readonly view: WalletPayView;
  readonly onChoose: (key: string) => void;
  readonly onPay: () => void;
  readonly onRetry: () => void;
  readonly onSwitchWallet: () => void;
  readonly onCancel: () => void;
}

const said = words.fragmentsPage.walletPay;

const chainName = (option: WalletPayOption) => said.chains[option.network];

export const WalletPayPanel = (props: WalletPayPanelProps) => {
  const sending = props.view.kind === "pick" && props.view.sending;
  const scroller = useMarksMoreBelow();
  return (
    <AppPanel title={said.title} fill className="wallet-pay-panel">
      <div className="wallet-pay" data-wallet-pay={props.view.kind}>
        <div ref={scroller} className="wallet-pay-scroll">
          <AppFigure tone="gold" value={words.fragmentsPage.price(props.cents)} label={props.label} />
          <PayingFrom
            wallet={props.wallet.name}
            address={props.wallet.address}
            disabled={sending}
            onChange={props.onSwitchWallet}
          />
          <WalletPayBody {...props} />
        </div>
        <div className="wallet-pay-action" data-wallet-pay-actions>
          {props.view.kind === "pick" && <WalletPayButton {...props} view={props.view} />}
          <AppButton kind="quiet" disabled={sending} onClick={props.onCancel}>
            {said.back}
          </AppButton>
        </div>
      </div>
    </AppPanel>
  );
};

const WalletPayBody = ({ view, cents, onChoose, onPay, onRetry }: WalletPayPanelProps) => {
  if (view.kind === "reading") return <AppNotice line={words.fragmentsPage.walletPending} />;
  if (view.kind === "readFailed")
    return <AppNotice tone="bad" line={said.readFailed} actions={<RetryButton onRetry={onRetry} />} />;
  if (view.kind === "nothing") return <AppNotice tone="warn" line={said.nothingPayable(cents)} />;
  if (view.kind === "notice") return <AppNotice tone="warn" line={view.line} />;
  const chosen = chosenOf(view);
  return (
    <>
      {view.problem && <WalletPayProblemNotice problem={view.problem} chain={chainName(chosen)} onRetry={onPay} />}
      <div className="flex flex-col gap-2" data-wallet-pay-tokens>
        <span className="text-app-label text-app-muted">{said.pick}</span>
        <div className="wallet-pay-tokens">
          {view.options.map((option) => (
            <WalletPayRow
              key={option.key}
              option={option}
              chosen={option.key === chosen.key}
              disabled={view.sending}
              onChoose={() => onChoose(option.key)}
            />
          ))}
        </div>
      </div>
    </>
  );
};

type PickView = Extract<WalletPayView, { kind: "pick" }>;

const chosenOf = (view: PickView) => view.options.find((option) => option.key === view.chosen) ?? view.options[0]!;

const WalletPayButton = ({ view, cents, onPay }: WalletPayPanelProps & { view: PickView }) => {
  const chosen = chosenOf(view);
  return (
    <AppButton
      kind="primary"
      size="lg"
      icon={PAY_TOKEN_MARKS[chosen.token]}
      data-wallet-pay-key={chosen.key}
      disabled={view.sending}
      busy={view.sending ? words.wallet.checkWallet : undefined}
      onClick={onPay}
    >
      {said.pay(cents, chosen.token, chainName(chosen))}
    </AppButton>
  );
};

const WalletPayRow = ({
  option,
  chosen,
  disabled,
  onChoose,
}: {
  option: WalletPayOption;
  chosen: boolean;
  disabled: boolean;
  onChoose: () => void;
}) => (
  <div data-wallet-pay-option={option.key} data-chosen={chosen || undefined}>
    <AppRow
      own={chosen}
      lead={
        <span className="wallet-pay-mark">
          <Icon name={PAY_TOKEN_MARKS[option.token]} size={36} />
          <Icon name={WALLET_PAY_CHAIN_MARKS[option.network]} size={18} className="wallet-pay-mark__chain" />
        </span>
      }
      title={said.token(option.token, chainName(option))}
      detail={
        <>
          {said.balance(option.held, option.token)}
          {option.gasless && <span className="wallet-pay-token__free">{words.fragmentsPage.walletPay.noFee}</span>}
        </>
      }
      trail={chosen ? <Icon name="check" size={20} /> : undefined}
      onClick={disabled ? undefined : onChoose}
    />
  </div>
);

const WalletPayProblemNotice = ({
  problem,
  chain,
  onRetry,
}: {
  problem: WalletPayProblem;
  chain: string;
  onRetry: () => void;
}) => {
  if (problem.kind === "priceFailed")
    return <AppNotice tone="bad" line={said.priceFailed} actions={<RetryButton onRetry={onRetry} />} />;
  if (problem.kind === "walletFailed")
    return (
      <AppNotice
        tone="bad"
        line={words.fragmentsPage.checkoutFailed.wallet}
        actions={<RetryButton onRetry={onRetry} />}
      />
    );
  if (problem.kind === "declined") return <AppNotice tone="warn" line={said.declined} />;
  if (problem.kind === "switchChain") return <AppNotice tone="warn" line={said.switchChain(chain)} />;
  return <AppNotice tone="warn" line={problem.line} />;
};

const RetryButton = ({ onRetry }: { onRetry: () => void }) => (
  <AppButton kind="secondary" onClick={onRetry}>
    {words.tryAgain}
  </AppButton>
);
