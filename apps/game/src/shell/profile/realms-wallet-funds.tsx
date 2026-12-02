import { WALLET_WORDS, CANCEL } from "@/ui/design-system/kit/words";
import { formatTypedNumber } from "@bibliothecadao/types";
import { MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";
import { isSameStarknetAddress } from "@realms-world/identity";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";

import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppField, AppNotice } from "@/ui/design-system/kit/app-elements";
import { Icon } from "@/ui/design-system/icon";

import { PAY_TOKEN_ICONS } from "../shop/pay-tokens";
import { tokenTextOf, tokenUnitsOf, transferCall } from "../value/ledger";
import { invalidateWalletBalances, useWalletFunds } from "../value/use-lords-balance";
import { tokenBalanceQuery } from "../value/token-balance";
import { WalletUnread } from "../value/wallet-unread";

const WalletSign = lazy(() =>
  import("@/shell/value/wallet-actions").then((module) => ({ default: module.WalletSign })),
);

interface Holding {
  key: MainnetToken;
  address: string;
  balance: bigint;
}

type Stage =
  | { kind: "view" }
  | { kind: "form" }
  | { kind: "confirm"; holding: Holding; to: string; amount: bigint }
  | { kind: "sent" };

const OTHER_TOKENS = (Object.keys(MAINNET_TOKENS) as MainnetToken[]).filter((key) => key !== "lords");

export const RealmsWalletFunds = ({
  address,
  onSending,
}: {
  address: string;
  /** A send is being written or confirmed: the panel around it steps aside until it ends. */
  onSending?: (sending: boolean) => void;
}) => {
  const queryClient = useQueryClient();
  const reading = useHoldings(address);
  const [stage, setStage] = useState<Stage>({ kind: "view" });
  const sending = stage.kind === "form" || stage.kind === "confirm";
  useEffect(() => {
    onSending?.(sending);
  }, [onSending, sending]);
  if (!reading) return null;
  const held = reading.holdings.filter(({ key, balance }) => key === "lords" || balance > 0n);
  switch (stage.kind) {
    case "form":
      return (
        <SendForm
          self={address}
          holdings={held.filter(({ balance }) => balance > 0n)}
          onReview={(holding, to, amount) => setStage({ kind: "confirm", holding, to, amount })}
          onCancel={() => setStage({ kind: "view" })}
        />
      );
    case "confirm":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-app-body text-app-ink">
            {WALLET_WORDS.sendLine(
              tokenTextOf(stage.amount, decimalsOf(stage.holding)),
              symbolOf(stage.holding),
              shortAddress(stage.to),
            )}
          </p>
          <Suspense fallback={null}>
            <WalletSign
              owner={address}
              calls={[transferCall(stage.holding.address, stage.to, stage.amount)]}
              onLanded={() => {
                setStage({ kind: "sent" });
                void invalidateWalletBalances(queryClient);
              }}
            />
          </Suspense>
          <AppButton kind="quiet" onClick={() => setStage({ kind: "view" })}>
            {CANCEL}
          </AppButton>
        </div>
      );
    default:
      return (
        <div className="flex flex-col gap-3">
          {stage.kind === "sent" && <AppNotice tone="good" line={WALLET_WORDS.sent} />}
          {held.map((holding) => (
            <span key={holding.key} className="flex items-center gap-3" data-wallet-holding={holding.key}>
              <Icon name={PAY_TOKEN_ICONS[holding.key]} size={30} />
              <span className="text-app-heading text-app-ink">{`${heldText(holding)} ${symbolOf(holding)}`}</span>
            </span>
          ))}
          {reading.unread && <WalletUnread onRetry={reading.retry} />}
          <AppButton
            kind="secondary"
            icon="arrow-right"
            disabled={held.every(({ balance }) => balance === 0n)}
            onClick={() => setStage({ kind: "form" })}
          >
            {WALLET_WORDS.send}
          </AppButton>
        </div>
      );
  }
};

const SendForm = ({
  self,
  holdings,
  onReview,
  onCancel,
}: {
  self: string;
  holdings: Holding[];
  onReview: (holding: Holding, to: string, amount: bigint) => void;
  onCancel: () => void;
}) => {
  const [chosen, setChosen] = useState<MainnetToken>(holdings[0]!.key);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const holding = holdings.find(({ key }) => key === chosen) ?? holdings[0]!;
  const units = tokenUnitsOf(amount, decimalsOf(holding));
  const amountOk = units !== null && units > 0n && units <= holding.balance;
  const toOk = isStarknetAddress(to) && !isSameStarknetAddress(to, self);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (toOk && amountOk) onReview(holding, to.trim(), units!);
      }}
    >
      <span className="flex flex-col gap-1.5">
        <span className="text-app-label text-app-muted">{WALLET_WORDS.sendToken}</span>
        <span className="flex flex-wrap gap-2" data-send-tokens>
          {holdings.map((each) => (
            <button
              key={each.key}
              type="button"
              className="app-choice flex items-center gap-2 px-3 py-2"
              aria-pressed={each.key === holding.key}
              onClick={() => {
                setChosen(each.key);
                setAmount("");
              }}
            >
              <Icon name={PAY_TOKEN_ICONS[each.key]} size={22} />
              <span>{symbolOf(each)}</span>
            </button>
          ))}
        </span>
      </span>
      <AppField
        label={WALLET_WORDS.sendTo}
        icon="backpack"
        placeholder="0x…"
        autoComplete="off"
        spellCheck={false}
        value={to}
        hint={WALLET_WORDS.sendToHint}
        error={to && !toOk ? WALLET_WORDS.notAnAddress : undefined}
        onChange={(event) => setTo(event.target.value)}
      />
      <AppField
        label={WALLET_WORDS.sendAmount}
        icon={PAY_TOKEN_ICONS[holding.key]}
        inputMode="decimal"
        value={amount}
        hint={WALLET_WORDS.inWallet(tokenTextOf(holding.balance, decimalsOf(holding)), symbolOf(holding))}
        error={amount && !amountOk ? WALLET_WORDS.notAnAmount : undefined}
        onChange={(event) => setAmount(event.target.value)}
      />
      <span className="flex justify-end">
        <AppButton kind="quiet" onClick={() => setAmount(tokenTextOf(holding.balance, decimalsOf(holding)))}>
          {WALLET_WORDS.sendMax}
        </AppButton>
      </span>
      <div className="grid grid-cols-2 gap-3">
        <AppButton kind="quiet" onClick={onCancel}>
          {CANCEL}
        </AppButton>
        <AppButton kind="primary" type="submit" disabled={!toOk || !amountOk}>
          {WALLET_WORDS.review}
        </AppButton>
      </div>
    </form>
  );
};

const useHoldings = (address: string) => {
  const funds = useWalletFunds(address);
  const others = useQueries({
    queries: OTHER_TOKENS.map((key) => tokenBalanceQuery(MAINNET_TOKENS[key].address, address)),
  });
  if (!funds.data) return null;
  const read = OTHER_TOKENS.flatMap((key, index): Holding[] => {
    const balance = others[index]?.data;
    return balance === undefined ? [] : [{ key, address: MAINNET_TOKENS[key].address, balance }];
  });
  return {
    holdings: [{ key: "lords", address: funds.data.token, balance: funds.data.balance } satisfies Holding, ...read],
    unread: others.some(({ isError }) => isError),
    retry: () => {
      for (const other of others) if (other.isError) void other.refetch();
    },
  };
};

const decimalsOf = ({ key }: Holding) => MAINNET_TOKENS[key].decimals;
const symbolOf = ({ key }: Holding) => MAINNET_TOKENS[key].symbol;
const heldText = (holding: Holding) => formatTypedNumber(Number(tokenTextOf(holding.balance, decimalsOf(holding))));

const isStarknetAddress = (text: string) => {
  const value = text.trim();
  return /^0x[0-9a-fA-F]{1,64}$/.test(value) && BigInt(value) > 0n && BigInt(value) < 2n ** 251n;
};
