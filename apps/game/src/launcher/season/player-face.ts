import type { usePlayerNames } from "@/hooks/use-player-profile";
import { playerPortraitUrl } from "@/services/identity/player-portrait";

import type { PlayerFace } from "./season-screen";

export const faceOf = (names: ReturnType<typeof usePlayerNames>, account: string): PlayerFace => {
  const { state, text } = names.reading(account);
  return { state, name: text, portraitUrl: playerPortraitUrl(account, names.profile(account).portrait) };
};
