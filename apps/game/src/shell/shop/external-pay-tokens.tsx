import type { ExternalPayTokenKey } from "@realms-world/chain";
import type { OfferedPayToken } from "@realms-world/identity";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { AppButton, AppChoice } from "@/ui/design-system/kit/app-elements";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";

export const EXTERNAL_PAY_TOKEN_ICONS = {
  usdc: "brand-usdc",
  eth: "brand-eth",
  sol: "brand-sol",
} as const satisfies Record<ExternalPayTokenKey, IconMeaning>;

export const ExternalPayTokens = ({
  tokens,
  chosen,
  disabled,
  onChoose,
}: {
  tokens: readonly OfferedPayToken[];
  chosen: OfferedPayToken;
  disabled: boolean;
  onChoose: (token: OfferedPayToken) => void;
}) => (
  <div className="flex flex-col gap-2" data-external-pay-tokens>
    <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.chooseToken}</span>
    <div className="grid grid-cols-2 gap-2">
      {tokens.map((token) => (
        <AppChoice
          key={token.key}
          icon={EXTERNAL_PAY_TOKEN_ICONS[token.key]}
          title={token.symbol}
          selected={token.key === chosen.key}
          disabled={disabled}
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
  <div className="flex items-center justify-between gap-2" data-paying-from>
    <span className="text-app-label text-app-muted">
      {FRAGMENTS_PAGE_WORDS.payingFrom(wallet, shortAddress(address))}
    </span>
    <AppButton kind="quiet" disabled={disabled} onClick={onChange}>
      {FRAGMENTS_PAGE_WORDS.changeWallet}
    </AppButton>
  </div>
);
