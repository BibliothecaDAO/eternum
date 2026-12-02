import { WALLET_WORDS, CANCEL, SHOP_WORDS } from "@/ui/design-system/kit/words";
import { formatExact } from "@bibliothecadao/types";
import { MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";
import { isSameStarknetAddress } from "@realms-world/identity";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";

import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppField, AppNotice, AppRow } from "@/ui/design-system/kit/app-elements";
import { useCopy } from "@/hooks/use-copy";
import { Icon } from "@/ui/design-system/icon";

import { PAY_TOKEN_ICONS } from "../shop/pay-tokens";
import { tokenTextOf, tokenUnitsOf, transferCall } from "../value/ledger";
import { invalidateWalletBalances, useWalletFunds } from "../value/use-lords-balance";
import { tokenBalanceQuery } from "../value/token-balance";
import { WalletUnread } from "../value/wallet-unread";
import { ConvertForm, convertLineOf, isConvertible, type ConvertReview } from "./realms-wallet-convert";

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
  | { kind: "convert" }
  | { kind: "confirm-convert"; review: ConvertReview }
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
  const sending = stage.kind !== "view" && stage.kind !== "sent";
  useEffect(() => {
    onSending?.(sending);
  }, [onSending, sending]);
  if (!reading) return null;
  const held = reading.holdings.filter(({ balance }) => balance > 0n);
  switch (stage.kind) {
    case "form":
      return (
        <SendForm
          self={address}
          holdings={reading.holdings}
          onReview={(holding, to, amount) => setStage({ kind: "confirm", holding, to, amount })}
          onCancel={() => setStage({ kind: "view" })}
        />
      );
    case "convert":
      return (
        <ConvertForm
          holdings={reading.holdings}
          onReview={(review) => setStage({ kind: "confirm-convert", review })}
          onCancel={() => setStage({ kind: "view" })}
        />
      );
    case "confirm-convert":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-app-body text-app-ink">{convertLineOf(stage.review)}</p>
          <Suspense fallback={null}>
            <WalletSign
              owner={address}
              calls={stage.review.calls}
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
        <div className="flex flex-col gap-4">
          {stage.kind === "sent" && <AppNotice tone="good" line={WALLET_WORDS.sent} />}
          <span className="grid grid-cols-2 gap-2">
            <ReceiveButton address={address} />
            <AppButton
              kind="primary"
              icon="arrow-right"
              disabled={held.length === 0}
              onClick={() => setStage({ kind: "form" })}
            >
              {WALLET_WORDS.send}
            </AppButton>
          </span>
          <section className="flex flex-col gap-1">
            <span className="text-app-label text-app-muted">{WALLET_WORDS.holdings}</span>
            {reading.holdings.map((holding) => (
              <div key={holding.key} data-wallet-holding={holding.key}>
                <AppRow
                  lead={<Icon name={PAY_TOKEN_ICONS[holding.key]} size={32} />}
                  title={symbolOf(holding)}
                  trail={<b className="text-app-strong text-app-ink">{heldText(holding)}</b>}
                />
              </div>
            ))}
          </section>
          {reading.holdings.some(isConvertible) && (
            <AppButton kind="quiet" icon="swap" onClick={() => setStage({ kind: "convert" })}>
              {WALLET_WORDS.convert}
            </AppButton>
          )}
          {reading.unread && <WalletUnread onRetry={reading.retry} />}
        </div>
      );
  }
};

const ReceiveButton = ({ address }: { address: string }) => {
  const { copy, copied } = useCopy<"address">();
  return (
    <AppButton kind="secondary" icon={copied("address") ? "check" : "copy"} onClick={() => copy("address", address)}>
      {copied("address") ? SHOP_WORDS.copied : WALLET_WORDS.receive}
    </AppButton>
  );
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
  const [chosen, setChosen] = useState<MainnetToken>(() => holdings.find(({ balance }) => balance > 0n)!.key);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const holding = holdings.find(({ key }) => key === chosen);
  const balance = holding?.balance ?? 0n;
  const { decimals, symbol } = MAINNET_TOKENS[chosen];
  const choices = holdings.filter((each) => each.balance > 0n || each.key === chosen);
  const units = tokenUnitsOf(amount, decimals);
  const amountOk = holding !== undefined && units !== null && units > 0n && units <= balance;
  const toOk = isStarknetAddress(to) && !isSameStarknetAddress(to, self);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (toOk && amountOk) onReview(holding!, to.trim(), units!);
      }}
    >
      <span className="flex flex-col gap-1.5">
        <span className="text-app-label text-app-muted">{WALLET_WORDS.sendToken}</span>
        <span className="flex flex-wrap gap-2" data-send-tokens>
          {choices.map((each) => (
            <button
              key={each.key}
              type="button"
              className="app-choice flex items-center gap-2 px-3 py-2"
              aria-pressed={each.key === chosen}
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
        icon={PAY_TOKEN_ICONS[chosen]}
        inputMode="decimal"
        value={amount}
        hint={WALLET_WORDS.inWallet(tokenTextOf(balance, decimals), symbol)}
        error={amount && !amountOk ? WALLET_WORDS.notAnAmount : undefined}
        onChange={(event) => setAmount(event.target.value)}
      />
      <span className="flex justify-end">
        <AppButton kind="quiet" onClick={() => setAmount(tokenTextOf(balance, decimals))}>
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
  if (funds.isPending) return null;
  const read = OTHER_TOKENS.flatMap((key, index): Holding[] => {
    const balance = others[index]?.data;
    return balance === undefined ? [] : [{ key, address: MAINNET_TOKENS[key].address, balance }];
  });
  const lords: Holding[] = funds.data ? [{ key: "lords", address: funds.data.token, balance: funds.data.balance }] : [];
  return {
    holdings: [...lords, ...read],
    unread: funds.isError || others.some(({ isError }) => isError),
    retry: () => {
      if (funds.isError) void funds.refetch();
      for (const other of others) if (other.isError) void other.refetch();
    },
  };
};

const decimalsOf = ({ key }: Holding) => MAINNET_TOKENS[key].decimals;
const symbolOf = ({ key }: Holding) => MAINNET_TOKENS[key].symbol;
const heldText = (holding: Holding) => {
  const [whole, fraction] = tokenTextOf(holding.balance, decimalsOf(holding)).split(".");
  return fraction ? `${formatExact(BigInt(whole!))}.${fraction}` : formatExact(BigInt(whole!));
};

const isStarknetAddress = (text: string) => {
  const value = text.trim();
  return /^0x[0-9a-fA-F]{1,64}$/.test(value) && BigInt(value) > 0n && BigInt(value) < 2n ** 251n;
};
