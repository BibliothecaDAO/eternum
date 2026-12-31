import { useCopy } from "@/hooks/use-copy";
import { useGiftedSealCodes } from "@/shell/play/gifted-seal-codes";
import { windowKit } from "@/three/game-ui/window-kit";
import { text } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "../windows/service-failure";
import { smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { codeEntry } from "./code-entry";
import { giftRow } from "./gift-row";
import { GrantedCard } from "./granted-card";
import { type CodeReading, useCodeEntry } from "./use-code-entry";

interface CodeWindowProps {
  owner: string;
  onClose: () => void;
}

export const CodeWindow = (props: CodeWindowProps) => {
  const reading = useCodeEntry(props.owner);
  if (reading.granted) return <GrantedCard granted={reading.granted} onCollect={reading.collect} />;
  return <CodeForm {...props} reading={reading} />;
};

const CodeForm = ({ owner, onClose, reading }: CodeWindowProps & { reading: CodeReading }) => {
  const { unread, heldLine, entry } = reading;
  const gifts = useGiftedSealCodes(owner).data?.gifts ?? [];
  const copying = useCopy<string>();
  useSmallWindow(
    smallWindow({
      title: words.sealCode.haveCode,
      close: onClose,
      body: () => [
        windowKit().read(words.sealCode.line),
        unread && serviceFailure("season", unread),
        heldLine !== null && windowKit().notice({ tint: "good", iconUrl: courtIcon("final-seal"), line: heldLine }),
        ...(entry ? codeEntry(words.sealCode.label, entry) : []),
        gifts.length > 0 && text(words.shop.giftedCodesTitle, windowKit().look.type.strong, windowKit().look.tone.gold),
        ...gifts.map((gift) => giftRow(gift, copying)),
        copying.failed && windowKit().notice({ tint: "bad", line: words.invite.copyFailed, urgent: true }),
      ],
    }),
  );
  return null;
};
