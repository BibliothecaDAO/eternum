import { CONVERT_TARGETS, MAINNET_TOKENS } from "@realms-world/chain";

import type { Holding } from "@/shell/profile/wallet-holdings";
import { PAY_TOKEN_ICONS } from "@/shell/shop/pay-tokens";
import { windowKit } from "@/three/game-ui/window-kit";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { holdingRow } from "./holding-row";
import { smallWindow } from "./small-window";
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
      title: words.wallet.convert,
      close: onClose,
      body: (_width, _height, phone) => [
        windowKit().tabs({
          label: words.wallet.convertInto,
          phone,
          chosen: convert.target,
          choose: convert.choose,
          choices: CONVERT_TARGETS.map((key) => ({
            key,
            label: MAINNET_TOKENS[key].symbol,
            iconUrl: courtIcon(PAY_TOKEN_ICONS[key]),
          })),
        }),
        ...convert.sells.map(({ holding, worth }) => holdingRow(holding, { worth })),
        convert.sells.length === 0 &&
          windowKit().notice({ tint: "accent", line: words.wallet.convertNothing(convert.symbol) }),
        windowKit().button(words.wallet.convertTo(convert.symbol), () => onReview(convert.review()), {
          kind: "primary",
          size: "large",
          disabled: !convert.ready,
        }),
      ],
    }),
  );
  return null;
};
