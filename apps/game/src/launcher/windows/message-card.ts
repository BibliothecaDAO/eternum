import type { UiPageSize } from "@/three/ui/parts/page";
import type { MessageCardOptions } from "@/three/ui/parts/message-card";
import { button, messageCard } from "@/three/ui/ui-kit";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { type Painting, paintingFile } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";

import { PAGE_HEIGHT_MARGIN, PAGE_MARGIN } from "./small-window";
import { useSmallWindow } from "./window-slot";

const CARD_WIDTH = 420;

export interface Message extends Pick<
  MessageCardOptions,
  "name" | "title" | "focus" | "lines" | "amount" | "timeLeft" | "steps"
> {
  painting: Painting;
  medal: IconMeaning;
  action?: { label: string; busy?: string; press: () => void };
  dismiss?: string;
  close: () => void;
}

const widthIn = ({ width, phone }: UiPageSize): number =>
  phone ? width - PAGE_MARGIN : Math.min(CARD_WIDTH, width - PAGE_MARGIN);

export const MessageCard = ({ painting, medal, action, dismiss = words.notNow, close, ...told }: Message) => {
  const { label, busy, press } = action ?? { label: words.ok, press: close };
  useSmallWindow({
    close,
    dialog: (size) =>
      messageCard({
        ...told,
        paintingUrl: paintingFile(painting),
        medalUrl: iconUrl(medal, 128),
        closing: { label: dismiss, iconUrl: iconUrl("close"), close },
        action: button(label, press, { kind: "primary", busy }),
        width: widthIn(size),
        maxHeight: size.height - PAGE_HEIGHT_MARGIN,
      }),
  });
  return null;
};
