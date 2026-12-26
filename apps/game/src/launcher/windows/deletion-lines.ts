import { paragraph, button, loadingRows, read, TONE, TYPE, notice } from "@/three/ui/ui-kit";
import { column, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { emailCodeNodes } from "./email-code-nodes";
import { holdingRow } from "./holding-row";
import type { AccountDeletion, LeftInWallet } from "./use-account-deletion";

export const deletionLines = (deletion: AccountDeletion, width: number): UiChildren => {
  const { left, hasBackup, entry, confirming, confirm, openWallet } = deletion;
  const { accountDeletion } = words;
  if (confirming) return [read(accountDeletion.confirm), ...emailCodeNodes(entry, width)];
  return [
    notice({ tint: "bad", line: accountDeletion.intro, urgent: true }),
    ...leftInWallet(left, openWallet),
    consequences(accountDeletion.goesTitle, accountDeletion.goes),
    consequences(accountDeletion.staysTitle, hasBackup ? accountDeletion.staysWithBackup : accountDeletion.stays),
    button(accountDeletion.sendCode, confirm, { kind: "danger", iconUrl: iconUrl("mail") }),
  ];
};

const heading = (title: string) => text(title, TYPE.strong, TONE.ink, { element: { tag: "h2" } });

const consequences = (title: string, lines: readonly string[]): UiBox =>
  column([heading(title), bulleted(lines)], { key: title, gap: 6, element: { tag: "section", label: title } });

const bulleted = (lines: readonly string[]): UiBox =>
  column(
    lines.map((line) => paragraph({ key: line, parts: [line], tint: "muted", bullet: true })),
    { gap: 4, element: { tag: "ul", attributes: { role: "list" } } },
  );

const leftInWallet = ({ held, reading, retry }: LeftInWallet, openWallet: () => void): UiChildren => [
  reading && loadingRows(words.wallet.holdings, 1),
  held.length > 0 &&
    column(
      [
        heading(words.accountDeletion.walletHolds),
        ...held.map((holding) => holdingRow(holding)),
        button(words.wallet.send, openWallet, { iconUrl: iconUrl("arrow-right") }),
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
