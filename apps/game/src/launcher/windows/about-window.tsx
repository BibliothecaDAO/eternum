import { DOCS_ADDRESS } from "@/config/app-address";
import { words } from "@/ui/design-system/kit/words";

import { toggleAbout, useIsAboutOpen } from "./about-open";
import { guideRow, linkLines, openInNewTab } from "./link-lines";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

export const AboutOverPlaces = () => useIsAboutOpen() && <AboutWindow />;

const AboutWindow = () => {
  useSmallWindow(
    smallWindow({
      title: words.launcherHome.about,
      close: toggleAbout,
      gap: 14,
      body: (width) => [guideRow(() => openInNewTab(DOCS_ADDRESS)), ...linkLines(width, openInNewTab)],
    }),
  );
  return null;
};
