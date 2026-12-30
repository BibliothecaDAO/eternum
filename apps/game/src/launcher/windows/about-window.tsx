import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { words } from "@/ui/design-system/kit/words";

import { toggleAbout, useIsAboutOpen } from "./about-open";
import { linkLines } from "./link-lines";
import { useReadingOver } from "./reading-over";
import { windowBanner, smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const ABOUT_WIDTH = 580;

export const AboutOverPlaces = () => useIsAboutOpen() && <AboutWindow />;

const AboutWindow = () => {
  const { open, reading } = useReadingOver();
  useSmallWindow(
    smallWindow({
      banner: windowBanner("realms-atlas", "info"),
      title: words.launcherHome.about,
      close: toggleAbout,
      computerWidth: ABOUT_WIDTH,
      gap: 6,
      body: () => linkLines(HOW_TO_PLAY_BY_MODE.frontier, open),
    }),
  );
  return reading;
};
