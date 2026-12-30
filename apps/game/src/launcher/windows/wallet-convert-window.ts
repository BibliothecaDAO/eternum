import { CONVERT_TARGETS, MAINNET_TOKENS } from "@realms-world/chain";

import type { Holding } from "@/shell/profile/wallet-holdings";
import { PAY_TOKEN_ICONS } from "@/shell/shop/pay-tokens";
import { button, tabs, notice } from "@/three/ui/ui-kit";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { holdingRow } from "./holding-row";
import { windowBanner, smallWindow } from "./small-window";
import { type ConvertReview, useWalletConvert } from "./use-wallet-convert";
import { useSmallWindow } from "./window-slot";

export const ConvertWindow = ({
  holdings,
  onReview,
  onClose,
}: {
  holdings: readonly Holding[];
  onReview: (review: ConvertReview) => void;
  onClose: () => void;
}) => {
  const convert = useWalletConvert(holdings);
  useSmallWindow(
    smallWindow({
      banner: windowBanner("shop-harbor", "swap", words.profile.walletTab),
      title: words.wallet.convert,
      close: onClose,
      body: (_width, _height, phone) => [
        tabs({
          label: words.wallet.convertInto,
          phone,
          chosen: convert.target,
          choose: convert.choose,
          choices: CONVERT_TARGETS.map((key) => ({
            key,
            label: MAINNET_TOKENS[key].symbol,
            iconUrl: iconUrl(PAY_TOKEN_ICONS[key]),
          })),
        }),
        ...convert.sells.map(({ holding, worth }) => holdingRow(holding, { worth })),
        convert.sells.length === 0 && notice({ tint: "accent", line: words.wallet.convertNothing(convert.symbol) }),
        button(words.wallet.convertTo(convert.symbol), () => onReview(convert.review()), {
          kind: "primary",
          size: "large",
          disabled: !convert.ready,
        }),
      ],
    }),
  );
  return null;
};
