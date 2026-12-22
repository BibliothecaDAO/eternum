import { useState } from "react";

import { bullets, button, icon, listRow, loadingRows, read, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { PAY_TOKEN_ICONS } from "@/shell/shop/pay-tokens";
import { emailCodeNodes } from "./email-code-nodes";
import { smallWindow } from "./small-window";
import { type LeftInWallet, useAccountDeletion } from "./use-account-deletion";
import { heldText, type Holding, symbolOf } from "@/shell/profile/wallet-holdings";
import { notice } from "./window-kit";
import { useSmallWindow } from "./window-slot";

const HOLDING_ICON = 32;

export const DeletionWindow = ({ email, onClose }: { email: string; onClose: () => void }) => {
  const [confirming, setConfirming] = useState(false);
  const { left, entry, openWallet } = useAccountDeletion(email, confirming);
  useSmallWindow(
    smallWindow({
      title: words.accountDeletion.title,
      close: onClose,
      gap: 16,
      body: (width) =>
        confirming
          ? [read(words.accountDeletion.confirm), ...emailCodeNodes(entry, width)]
          : [
              notice({ tint: "bad", line: words.accountDeletion.intro, urgent: true }),
              ...leftInWallet(left, openWallet),
              consequences(words.accountDeletion.goesTitle, words.accountDeletion.goes),
              consequences(words.accountDeletion.staysTitle, words.accountDeletion.stays),
            ],
      actions: confirming
        ? undefined
        : [
            button(words.accountDeletion.sendCode, () => setConfirming(true), {
              kind: "danger",
              iconUrl: iconUrl("mail"),
            }),
          ],
    }),
  );
  return null;
};

const heading = (title: string) => text(title, TYPE.strong, TONE.ink, { element: { tag: "h2" } });

const consequences = (title: string, lines: readonly string[]): UiBox =>
  column([heading(title), bullets(lines)], { key: title, gap: 6, element: { tag: "section", label: title } });

const leftInWallet = ({ held, reading, retry }: LeftInWallet, openWallet: () => void): UiChildren => [
  reading && loadingRows(words.wallet.holdings, 1),
  held.length > 0 &&
    column(
      [
        heading(words.accountDeletion.walletHolds),
        ...held.map(holdingRow),
        button(words.wallet.send, openWallet, { kind: "primary", iconUrl: iconUrl("arrow-right") }),
      ],
      { key: "left", gap: 6, element: { tag: "section", label: words.accountDeletion.walletHolds } },
    ),
  retry &&
    notice({
      tint: "bad",
      line: words.wallet.walletUnread,
      action: button(words.wallet.tryAgain, retry),
      urgent: true,
    }),
];

const holdingRow = (holding: Holding): UiBox =>
  listRow({
    key: holding.key,
    lead: [icon(iconUrl(PAY_TOKEN_ICONS[holding.key]), HOLDING_ICON)],
    title: symbolOf(holding),
    end: [text(heldText(holding), TYPE.strong, TONE.ink)],
    attributes: { "data-wallet-holding": holding.key },
  });
