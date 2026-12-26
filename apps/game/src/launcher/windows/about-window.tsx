import { DOCS_ADDRESS } from "@/config/app-address";
import { words } from "@/ui/design-system/kit/words";

import { toggleAbout, useIsAboutOpen } from "./about-open";
import { linkLines, openInNewTab } from "./link-lines";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const ABOUT_WIDTH = 580;

export const AboutOverPlaces = () => useIsAboutOpen() && <AboutWindow />;

const AboutWindow = () => {
  useSmallWindow(
    smallWindow({
      title: words.launcherHome.about,
      close: toggleAbout,
      computerWidth: ABOUT_WIDTH,
      gap: 6,
      body: () => linkLines(DOCS_ADDRESS, openInNewTab),
    }),
  );
  return null;
};
