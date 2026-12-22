import { useCopy } from "@/hooks/use-copy";
import { useGiftedSealCodes } from "@/shell/play/gifted-seal-codes";
import { notice, read, TYPE, TONE } from "@/three/ui/ui-kit";
import { text } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "../windows/service-failure";
import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { codeEntry } from "./code-entry";
import { giftRow } from "./gift-row";
import { useCodeEntry } from "./use-code-entry";

export const CodeWindow = ({ owner, onClose }: { owner: string; onClose: () => void }) => {
  const { unread, heldLine, entry } = useCodeEntry(owner);
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const copying = useCopy<string>();
  useSmallWindow(
    smallWindow({
      title: words.sealCode.haveCode,
      close: onClose,
      body: () => [
        read(words.sealCode.line),
        unread && serviceFailure("season", unread),
        heldLine !== null && notice({ tint: "good", iconUrl: iconUrl("final-seal"), line: heldLine }),
        ...(entry ? codeEntry(words.sealCode.label, entry) : []),
        gifts.length > 0 && text(words.shop.giftedCodesTitle, TYPE.strong, TONE.gold),
        ...gifts.map((gift) => giftRow(gift, copying)),
        copying.failed && notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
      ],
    }),
  );
  return null;
};
