import type { DefaultWallet } from "@realms-world/identity";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { symbolOf, useHoldings } from "@/shell/profile/wallet-holdings";
import { invalidateWalletBalances } from "@/shell/value/token-balance";
import { button, loadingRows, read, notice, typingField } from "@/three/ui/ui-kit";
import { row, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "./failure-text";
import { holdingRow } from "./holding-row";
import { PasskeyWindow, walletUnread } from "./passkey-window";
import { windowBanner, smallWindow } from "./small-window";
import { type SendReview, useSendForm } from "./use-send-form";
import { type ConvertReview, isConvertible } from "./use-wallet-convert";
import { ConvertWindow } from "./wallet-convert-window";
import { TokensWindow } from "./wallet-tokens-window";
import { wholeAddress } from "./whole-address";
import { useSmallWindow } from "./window-slot";

type Stage =
  | { kind: "form" }
  | { kind: "tokens" }
  | { kind: "review"; review: SendReview }
  | { kind: "convert" }
  | { kind: "convert-review"; review: ConvertReview }
  | { kind: "done" };

export const WalletSendWindow = ({ onClose }: { onClose: () => void }) => {
  const { wallet, failed, retry } = useDefaultWallet();
  if (wallet) return <SendStages wallet={wallet} onClose={onClose} />;
  return <UnreadSend retry={failed ? retry : null} onClose={onClose} />;
};

const UnreadSend = ({ retry, onClose }: { retry: (() => void) | null; onClose: () => void }) => {
  useSmallWindow(
    smallWindow({
      banner: windowBanner("shop-harbor", "lords", words.profile.walletTab),
      title: words.wallet.send,
      close: onClose,
      body: () => [retry ? walletUnread(retry) : loadingRows(words.wallet.holdings, 3)],
    }),
  );
  return null;
};

const SendStages = ({ wallet, onClose }: { wallet: DefaultWallet; onClose: () => void }) => {
  const queryClient = useQueryClient();
  const reading = useHoldings(wallet.address);
  const form = useSendForm(wallet.address, reading.holdings);
  const [stage, setStage] = useState<Stage>({ kind: "form" });
  const toForm = () => setStage({ kind: "form" });
  const landed = () => {
    setStage({ kind: "done" });
    void invalidateWalletBalances(queryClient);
  };
  switch (stage.kind) {
    case "tokens":
      return (
        <TokensWindow
          address={wallet.address}
          reading={reading}
          chosen={form.holding?.key ?? null}
          choose={(key) => {
            form.choose(key);
            toForm();
          }}
          convert={reading.holdings.some(isConvertible) ? () => setStage({ kind: "convert" }) : null}
          onClose={toForm}
        />
      );
    case "convert":
      return (
        <ConvertWindow
          holdings={reading.holdings}
          onReview={(review) => setStage({ kind: "convert-review", review })}
          onClose={() => setStage({ kind: "tokens" })}
        />
      );
    case "review":
      return (
        <PasskeyWindow
          title={stage.review.title}
          body={[read(stage.review.line), wholeAddress(stage.review.to)]}
          calls={stage.review.calls}
          onLanded={landed}
          onCancel={toForm}
          onClose={onClose}
        />
      );
    case "convert-review":
      return (
        <PasskeyWindow
          title={words.wallet.convert}
          body={[read(stage.review.line)]}
          calls={stage.review.calls}
          onLanded={landed}
          onCancel={() => setStage({ kind: "convert" })}
          onClose={onClose}
        />
      );
    case "done":
      return <SentWindow onClose={onClose} />;
    case "form":
      return (
        <SendForm
          form={form}
          reading={reading}
          openTokens={() => setStage({ kind: "tokens" })}
          onReview={(review) => setStage({ kind: "review", review })}
          onClose={onClose}
        />
      );
  }
};

const SentWindow = ({ onClose }: { onClose: () => void }) => {
  useSmallWindow(
    smallWindow({
      banner: windowBanner("shop-harbor", "lords", words.profile.walletTab),
      title: words.wallet.send,
      close: onClose,
      body: () => [
        notice({ tint: "good", iconUrl: iconUrl("check"), line: words.wallet.sent }),
        button(words.close, onClose, { kind: "primary", size: "large" }),
      ],
    }),
  );
  return null;
};

interface SendFormProps {
  form: ReturnType<typeof useSendForm>;
  reading: ReturnType<typeof useHoldings>;
  openTokens: () => void;
  onReview: (review: SendReview) => void;
  onClose: () => void;
}

const SendForm = ({ form, reading, openTokens, onReview, onClose }: SendFormProps) => {
  const waiting = form.holding === undefined && reading.pending.length > 0;
  useSmallWindow(
    smallWindow({
      banner: windowBanner("shop-harbor", "lords", words.profile.walletTab),
      title: form.holding ? words.wallet.sendTitle(symbolOf(form.holding)) : words.wallet.send,
      close: onClose,
      gap: 16,
      body: () => [
        reading.unread && walletUnread(reading.retry),
        waiting ? loadingRows(words.wallet.holdings, 3) : null,
        ...(waiting ? [] : sendFields(form, openTokens, onReview)),
      ],
    }),
  );
  return null;
};

const sendFields = (
  form: SendFormProps["form"],
  openTokens: () => void,
  onReview: SendFormProps["onReview"],
): UiChildren => {
  const { review } = form;
  const onKey = (key: string) => {
    if (key !== "Enter" || !review) return false;
    onReview(review);
    return true;
  };
  return [
    form.holding
      ? holdingRow(form.holding, { open: openTokens })
      : button(words.wallet.holdings, openTokens, { iconUrl: iconUrl("backpack") }),
    typingField({
      label: words.wallet.sendTo,
      placeholder: "0x…",
      autofill: "off",
      value: form.to,
      hint: words.wallet.sendToHint,
      error: form.toError,
      onType: form.typeTo,
      onKey,
    }),
    row(
      [
        typingField({
          label: words.wallet.sendAmount,
          keyboard: "decimal",
          autofill: "off",
          value: form.amount,
          grow: 1,
          onType: form.typeAmount,
          onKey,
        }),
        button(words.wallet.sendMax, form.most, { disabled: form.holding === undefined }),
      ],
      { gap: 8, align: "end" },
    ),
    failureText(form.amountError),
    button(words.wallet.review, review && (() => onReview(review)), {
      kind: "primary",
      size: "large",
      disabled: !review,
    }),
  ];
};
