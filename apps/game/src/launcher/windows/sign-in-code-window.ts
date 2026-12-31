import { useWallClockSeconds } from "@/shell/use-now";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { column, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { clockIcon, clockLine } from "@/ui/design-system/kit/clock-line";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "./failure-text";
import { smallWindow } from "./small-window";
import { useCodeBoxes } from "./use-code-boxes";
import { useSmallWindow } from "./window-slot";

export const checkingLine = (): UiNode =>
  text(words.signIn.checking, windowKit().look.type.strong, windowKit().look.tone.muted);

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
    windowKit().button(words.signIn.newCode, onNewCode, {
      kind: "primary",
      iconUrl: courtIcon("mail"),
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
      body: (width, _height, phone) => [
        windowKit().listRow({
          key: "email",
          lead: [icon(courtIcon("mail"), 24)],
          title: phone ? words.signIn.codeSent : words.signIn.email,
          detail: email,
          wraps: true,
          end: [icon(courtIcon("edit"), 20)],
          press: onChangeEmail,
        }),
        column(
          [
            boxes({ label: words.signIn.code, refused: error !== null, most: width, disabled: checking || expired }),
            standing(),
            failureText(error ?? (expired ? words.signIn.codeExpired : null)),
          ],
          { gap: 20, align: "center" },
        ),
      ],
    }),
  );
  return null;
};

const expiryChip = (at: number, now: number): UiBox =>
  windowKit().chip(clockLine("expires", at, now), { iconUrl: courtIcon(clockIcon({ prefix: "expires", at, now })) });
