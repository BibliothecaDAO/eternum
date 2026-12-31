import type { SocialProvider } from "@realms-world/identity";

import { SIGN_IN_PROVIDER_MARKS } from "@/shell/sign-in/provider-marks";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { column, row } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "./failure-text";
import { checkingLine } from "./sign-in-code-window";
import { smallWindow } from "./small-window";
import { useCodeBoxes } from "./use-code-boxes";
import { useSmallWindow } from "./window-slot";

export const HandoffWindow = ({
  provider,
  checking,
  preparing,
  error,
  onCode,
  onRetry,
  onBrowser,
  onTyping,
  onClose,
}: {
  provider: SocialProvider;
  checking: boolean;
  preparing: boolean;
  error: string | null;
  onCode: (code: string) => Promise<boolean>;
  onRetry: () => void;
  onBrowser?: () => void;
  onTyping: () => void;
  onClose: () => void;
}) => {
  const boxes = useCodeBoxes(onCode, onTyping);
  const mark = courtIcon(SIGN_IN_PROVIDER_MARKS[provider]);
  useSmallWindow(
    smallWindow({
      title: words.signInProviderNames[provider],
      close: onClose,
      gap: 20,
      body: (width) => [
        row([icon(mark, 28), windowKit().read(words.signIn.handoff(provider), { grow: 1, element: { tag: "p" } })], {
          gap: 12,
          align: "center",
        }),
        column(
          [
            boxes({
              label: words.signIn.handoffCode(provider),
              refused: error !== null,
              most: width,
              disabled: checking,
            }),
            checking && checkingLine(),
            failureText(error),
          ],
          { gap: 12, align: "center" },
        ),
        windowKit().button(words.signIn.tryAgain(provider), onRetry, {
          iconUrl: mark,
          busy: preparing ? words.signIn.preparing : undefined,
        }),
        onBrowser &&
          windowKit().button(words.signIn.continueInBrowser, onBrowser, { iconUrl: courtIcon("external-link") }),
      ],
    }),
  );
  return null;
};
