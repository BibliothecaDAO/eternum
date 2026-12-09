import { EXTERNAL_PAY_TOKENS, type ExternalPayTokenKey, type WalletPayToken } from "@realms-world/chain";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppChoice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

export const PAY_TOKEN_MARKS = {
  USDC: "brand-usdc",
  USDT: "brand-usdt",
  ETH: "brand-eth",
  SOL: "brand-sol",
  LORDS: "lords",
} as const satisfies Record<WalletPayToken, IconMeaning>;

export const externalPayTokenIcon = (key: ExternalPayTokenKey): IconMeaning =>
  PAY_TOKEN_MARKS[EXTERNAL_PAY_TOKENS[key].symbol];

export const PayTokenPicker = <T extends { readonly key: string; readonly symbol: string }>({
  tokens,
  chosenKey,
  disabled = false,
  iconOf,
  priceOf,
  detailOf,
  isOut,
  onChoose,
}: {
  tokens: readonly T[];
  chosenKey: string;
  disabled?: boolean;
  iconOf: (token: T) => IconMeaning;
  priceOf?: (token: T) => string | undefined;
  detailOf?: (token: T) => string | undefined;
  isOut?: (token: T) => boolean;
  onChoose: (token: T) => void;
}) => (
  <div className="flex flex-col gap-2" data-pay-tokens>
    <span className="text-app-label text-app-muted">{words.fragmentsPage.chooseToken}</span>
    <div className="grid grid-cols-2 gap-2">
      {tokens.map((token) => (
        <AppChoice
          key={token.key}
          icon={iconOf(token)}
          title={token.symbol}
          price={priceOf?.(token)}
          detail={detailOf?.(token)}
          selected={token.key === chosenKey}
          disabled={disabled || (isOut?.(token) ?? false)}
          onClick={() => onChoose(token)}
        />
      ))}
    </div>
  </div>
);

export const PayingFrom = ({
  wallet,
  address,
  disabled,
  onChange,
}: {
  wallet: string;
  address: string;
  disabled: boolean;
  onChange: () => void;
}) => (
  <div className="flex flex-wrap items-center justify-between gap-2" data-paying-from>
    <span className="text-app-label text-app-muted">
      {words.fragmentsPage.walletPay.wallet(wallet, shortAddress(address))}
    </span>
    <AppButton kind="secondary" disabled={disabled} onClick={onChange}>
      {words.fragmentsPage.walletPay.switchWallet}
    </AppButton>
  </div>
);
