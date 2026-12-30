import type { MainnetToken } from "@realms-world/chain";

import { useCopy } from "@/hooks/use-copy";
import type { useHoldings } from "@/shell/profile/wallet-holdings";
import { button, icon, iconButton, listRow, loadingRows } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "./failure-text";
import { holdingRow } from "./holding-row";
import { walletUnread } from "./passkey-window";
import { windowBanner, smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const WALLET_ICON = 32;

export const TokensWindow = ({
  address,
  reading,
  chosen,
  choose,
  convert,
  onClose,
}: {
  address: string;
  reading: ReturnType<typeof useHoldings>;
  chosen: MainnetToken | null;
  choose: (key: MainnetToken) => void;
  convert: (() => void) | null;
  onClose: () => void;
}) => {
  const wallet = useWalletRow(address, words.wallet.realmsWallet);
  useSmallWindow(
    smallWindow({
      banner: windowBanner("shop-harbor", "backpack", words.profile.walletTab),
      title: words.wallet.holdings,
      close: onClose,
      body: () => [
        ...wallet(),
        ...reading.holdings.map((holding) =>
          holding.balance > 0n
            ? holdingRow(holding, { choose: () => choose(holding.key), chosen: holding.key === chosen })
            : holdingRow(holding),
        ),
        reading.pending.length > 0 && loadingRows(words.wallet.holdings, reading.pending.length),
        reading.unread && walletUnread(reading.retry),
        convert && button(words.wallet.convert, convert, { iconUrl: iconUrl("swap") }),
      ],
    }),
  );
  return null;
};

export const useWalletCopy = (address: string) => {
  const { copy, copied, failed } = useCopy<"address">();
  const done = copied("address");
  return {
    label: done ? words.shop.copied : words.wallet.copyAddress,
    iconUrl: iconUrl(done ? "check" : "copy"),
    press: () => copy("address", address),
    failure: failureText(failed ? words.wallet.copyAddressFailed : null),
  };
};

export const useWalletRow = (address: string, title: string, canCopy = true) => {
  const copy = useWalletCopy(address);
  return () => [
    listRow({
      key: "address",
      lead: [icon(iconUrl("backpack"), WALLET_ICON)],
      title,
      detail: shortAddress(address),
      controls: canCopy ? [iconButton(copy.label, copy.iconUrl, copy.press)] : undefined,
    }) satisfies UiBox,
    copy.failure,
  ];
};
