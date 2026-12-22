import { useWallClockSeconds } from "@/shell/use-now";
import { button, chip, icon, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { clockIcon, clockLine } from "@/ui/design-system/kit/clock-chip";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "./failure-text";
import { smallWindow } from "./small-window";
import { useCodeBoxes } from "./use-code-boxes";
import { useSmallWindow } from "./window-slot";

export const checkingLine = (): UiNode => text(words.signIn.checking, TYPE.strong, TONE.muted);

export const CodeWindow = ({
  email,
  expiresAt,
  checking,
  sending,
  error,
  onCode,
  onNewCode,
  onChangeEmail,
  onTyping,
  onClose,
}: {
  email: string;
  expiresAt: number | undefined;
  checking: boolean;
  sending: boolean;
  error: string | null;
  onCode: (code: string) => Promise<boolean>;
  onNewCode: () => void;
  onChangeEmail: () => void;
  onTyping: () => void;
  onClose: () => void;
}) => {
  const now = useWallClockSeconds();
  const boxes = useCodeBoxes(onCode, onTyping);
  const expired = expiresAt !== undefined && now >= expiresAt;
  const newCode = () =>
    button(words.signIn.newCode, onNewCode, {
      iconUrl: iconUrl("mail"),
      busy: sending ? words.signIn.sending : undefined,
    });
  const standing = (): UiNode => {
    if (checking) return checkingLine();
    if (expired || error !== null || expiresAt === undefined) return newCode();
    return expiryChip(expiresAt, now);
  };
  useSmallWindow(
    smallWindow({
      title: words.signIn.codeSent,
      close: onClose,
      body: (width) => [
        column(
          [
            sentTo(email, onChangeEmail),
            boxes({ label: words.signIn.code, refused: error !== null, most: width, disabled: checking || expired }),
            standing(),
            failureText(error),
          ],
          { gap: 20, align: "center" },
        ),
      ],
    }),
  );
  return null;
};

const sentTo = (email: string, change: () => void): UiBox =>
  row(
    [
      icon(iconUrl("mail"), 24),
      text(email, TYPE.strong, TONE.ink, { lines: 1, shrink: true, writtenByPlayer: true }),
      icon(iconUrl("edit"), 20),
    ],
    { gap: 8, height: 48, align: "center", element: { tag: "button", press: change } },
  );

const expiryChip = (at: number, now: number): UiBox =>
  chip(clockLine("expires", at, now), { iconUrl: iconUrl(clockIcon({ prefix: "expires", at, now })) });
