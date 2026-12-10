import { words } from "@/ui/design-system/kit/words";
import { MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";
import { isSameStarknetAddress } from "@realms-world/identity";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useState } from "react";
import { lazyComponent } from "@/utils/lazy-component";

import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppField, AppNotice } from "@/ui/design-system/kit/app-elements";
import { useCopy } from "@/hooks/use-copy";
import { Icon } from "@/ui/design-system/icon";

import { PAY_TOKEN_ICONS } from "../shop/pay-tokens";
import { tokenBalanceTextOf, tokenTextOf, tokenUnitsOf, transferCall } from "../value/ledger";
import { invalidateWalletBalances } from "../value/use-lords-balance";
import { ConvertForm, convertLineOf, isConvertible, type ConvertReview } from "./realms-wallet-convert";
import { decimalsOf, symbolOf, useHoldings, WalletHoldings, type Holding } from "./wallet-holdings";

const WalletSign = lazyComponent(() => import("@/shell/value/wallet-actions"), "WalletSign");

type Stage =
  | { kind: "view" }
  | { kind: "form" }
  | { kind: "confirm"; holding: Holding; to: string; amount: bigint }
  | { kind: "convert" }
  | { kind: "confirm-convert"; review: ConvertReview }
  | { kind: "sent" };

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
            {words.cancel}
          </AppButton>
        </div>
      );
    case "confirm":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-app-body text-app-ink">
            {words.wallet.sendLine(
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
            {words.cancel}
          </AppButton>
        </div>
      );
    default:
      return (
        <div className="flex flex-col gap-4">
          {stage.kind === "sent" && <AppNotice tone="good" line={words.wallet.sent} />}
          <span className="grid grid-cols-2 gap-2">
            <ReceiveButton address={address} />
            <AppButton
              kind="primary"
              icon="arrow-right"
              disabled={held.length === 0}
              onClick={() => setStage({ kind: "form" })}
            >
              {words.wallet.send}
            </AppButton>
          </span>
          <WalletHoldings reading={reading} />
          {reading.holdings.some(isConvertible) && (
            <AppButton kind="quiet" icon="swap" onClick={() => setStage({ kind: "convert" })}>
              {words.wallet.convert}
            </AppButton>
          )}
        </div>
      );
  }
};

const ReceiveButton = ({ address }: { address: string }) => {
  const { copy, copied } = useCopy<"address">();
  return (
    <AppButton kind="secondary" icon={copied("address") ? "check" : "copy"} onClick={() => copy("address", address)}>
      {copied("address") ? words.shop.copied : words.wallet.receive}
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
  const toRefusal = recipientRefusalOf(to, self);
  const toOk = toRefusal === null;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (toOk && amountOk) onReview(holding!, to.trim(), units!);
      }}
    >
      <span className="flex flex-col gap-1.5">
        <span className="text-app-label text-app-muted">{words.wallet.sendToken}</span>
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
        label={words.wallet.sendTo}
        icon="backpack"
        placeholder="0x…"
        autoComplete="off"
        spellCheck={false}
        value={to}
        hint={words.wallet.sendToHint}
        error={to ? (toRefusal ?? undefined) : undefined}
        onChange={(event) => setTo(event.target.value)}
      />
      <AppField
        label={words.wallet.sendAmount}
        icon={PAY_TOKEN_ICONS[chosen]}
        inputMode="decimal"
        value={amount}
        hint={words.wallet.inWallet(tokenBalanceTextOf(balance, decimals), symbol)}
        error={amount && !amountOk ? words.wallet.notAnAmount : undefined}
        onChange={(event) => setAmount(event.target.value)}
      />
      <span className="flex justify-end">
        <AppButton kind="quiet" onClick={() => setAmount(tokenTextOf(balance, decimals))}>
          {words.wallet.sendMax}
        </AppButton>
      </span>
      <div className="grid grid-cols-2 gap-3">
        <AppButton kind="quiet" onClick={onCancel}>
          {words.cancel}
        </AppButton>
        <AppButton kind="primary" type="submit" disabled={!toOk || !amountOk}>
          {words.wallet.review}
        </AppButton>
      </div>
    </form>
  );
};

const recipientRefusalOf = (to: string, self: string): string | null => {
  if (!isStarknetAddress(to)) return words.wallet.notAnAddress;
  if (isSameStarknetAddress(to.trim(), self)) return words.wallet.ownAddress;
  return null;
};

const isStarknetAddress = (text: string) => {
  const value = text.trim();
  return /^0x[0-9a-fA-F]{1,64}$/.test(value) && BigInt(value) > 0n && BigInt(value) < 2n ** 251n;
};
