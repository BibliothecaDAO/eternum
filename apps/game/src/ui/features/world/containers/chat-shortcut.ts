import { HUD_WORDS } from "@/ui/design-system/kit/words";

/** The one chat binding: the strip listens for it, Settings lists it next to the scene shortcuts. */
export const CHAT_SHORTCUT = { key: "Enter", description: HUD_WORDS.openChat } as const;
