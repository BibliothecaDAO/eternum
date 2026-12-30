import type { MessageCardOptions } from "@/three/ui/parts/message-card";
import { messageCard } from "@/three/ui/ui-kit";
import { type IconMeaning, bannerIconUrl } from "@/ui/design-system/icon-meaning";
import { type Painting, paintingFile } from "@/three/constants/paintings";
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
    dialog: (page) =>
      messageCard(
        {
          ...said,
          eyebrow: words.footer.realms,
          pictureUrl: paintingFile(painting),
          signUrl: bannerIconUrl(medal),
          action: action ?? { label: words.ok, press: close },
          closing: { label: dismiss, close },
          attributes: { "data-message": name },
        },
        page,
      ),
  });
  return null;
};
