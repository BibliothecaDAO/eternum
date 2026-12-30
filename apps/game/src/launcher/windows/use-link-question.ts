import { useState } from "react";

import { isRealmsSite } from "@/config/app-address";
import { words } from "@/ui/design-system/kit/words";

import { questionWindow, type SmallWindow } from "./small-window";

const openInNewTab = (url: URL) => void window.open(url.href, "_blank", "noopener,noreferrer");

export const useLinkQuestion = (): { open: (url: URL) => void; asked: SmallWindow | null } => {
  const [leavingFor, setLeavingFor] = useState<URL | null>(null);
  const stay = () => setLeavingFor(null);
  return {
    open: (url) => (isRealmsSite(url) ? openInNewTab(url) : setLeavingFor(url)),
    asked:
      leavingFor &&
      questionWindow({
        title: words.chat.leavingRealms,
        line: leavingFor.href,
        verb: words.chat.open,
        keepWord: words.cancel,
        kind: "primary",
        keep: stay,
        act: () => {
          openInNewTab(leavingFor);
          stay();
        },
      }),
  };
};
