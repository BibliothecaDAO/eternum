import { words } from "@/ui/design-system/kit/words";

/** The one chat binding: the strip listens for it, Settings lists it next to the scene shortcuts. */
export const CHAT_SHORTCUT = {
  key: "Enter",
  get description() {
    return words.hud.openChat;
  },
} as const;
