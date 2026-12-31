import type { MessageCardOptions } from "@/three/ui/parts/message-card";
import { windowKit } from "@/three/game-ui/window-kit";
import { words } from "@/ui/design-system/kit/words";

import { useSmallWindow } from "./window-slot";

export interface Message extends Pick<MessageCardOptions, "title" | "lines" | "rows"> {
  name: string;

  action?: MessageCardOptions["action"];
  dismiss?: string;
  close: () => void;
}

export const MessageCard = ({ name, action, dismiss = words.notNow, close, ...said }: Message) => {
  useSmallWindow({
    close,
    dialog: (page) =>
      windowKit().messageCard(
        {
          ...said,
          action: action ?? { label: words.ok, press: close },
          closing: { label: dismiss, close },
          attributes: { "data-message": name },
        },
        page,
      ),
  });
  return null;
};
