import type { MessageCardOptions } from "@/three/ui/parts/message-card";
import { messageCard } from "@/three/ui/ui-kit";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { type Painting, paintingFile } from "@/ui/design-system/kit/paintings";
import { words } from "@/ui/design-system/kit/words";

import { useSmallWindow } from "./window-slot";

export interface Message extends Pick<MessageCardOptions, "title" | "focus" | "lines" | "rows"> {
  name: string;
  painting: Painting;
  medal: IconMeaning;
  action?: MessageCardOptions["action"];
  dismiss?: string;
  close: () => void;
}

export const MessageCard = ({ name, painting, medal, action, dismiss = words.notNow, close, ...said }: Message) => {
  useSmallWindow({
    close,
    dialog: ({ seated, ...page }) =>
      messageCard(
        {
          ...said,
          pictureUrl: paintingFile(painting),
          signUrl: iconUrl(medal, 128),
          action: action ?? { label: words.ok, press: close },
          closing: seated === "open" ? undefined : { label: dismiss, iconUrl: iconUrl("close"), close },
          attributes: { "data-message": name },
        },
        { ...page, seated: seated !== undefined },
      ),
  });
  return null;
};
