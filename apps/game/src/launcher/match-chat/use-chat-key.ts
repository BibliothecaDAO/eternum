import { useEffect, useState } from "react";

import { useLatest } from "@/hooks/use-latest";
import { useChatRevealed } from "@/ui/features/social/realtime-chat/hooks/use-chat-revealed";
import { isKeyForSurface } from "@/utils/shortcuts/typing-target";

import { CHAT_SHORTCUT } from "./chat-shortcut";

export const useChatKey = (openChat: () => void, enabled: boolean): number => {
  const [presses, setPresses] = useState(0);
  const latest = useLatest(openChat);
  useChatRevealed(openChat);
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== CHAT_SHORTCUT.key || event.repeat || event.defaultPrevented || isKeyForSurface(event)) return;
      event.preventDefault();
      latest.current();
      setPresses((count) => count + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, latest]);
  return presses;
};
