import { sharedWords } from "@bibliothecadao/types";

import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";

import type { AttackedSite } from "./guard-attack";

export interface HomeNews {
  iconUrl: string;
  title: string;
  line: string | null;
  danger?: true;
  action?: { word: string; press: () => void };
}

export interface HomeHappenings {
  attack: (Pick<AttackedSite, "kind" | "siteName"> & { go: () => void }) | null;
}

export const homeNewsOf = ({ attack }: HomeHappenings): HomeNews | null => {
  if (attack)
    return {
      iconUrl: courtIcon("warning"),
      title: sharedWords.alerts.settings[attack.kind],
      line: attack.siteName,
      danger: true,
      action: { word: words.launcherHome.go, press: attack.go },
    };
  return null;
};
