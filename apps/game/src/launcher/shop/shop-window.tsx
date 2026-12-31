import { createElement } from "react";
import { courtMark, kitOf } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";
import { useFrameSheet } from "@/ui/features/frontier/use-frame-sheet";
import { useIsMatchInFront } from "../use-place-view";
import { useSmallWindow } from "../windows/window-slot";
import { smallWindow } from "../windows/small-window";
import { useCountsAsOpen } from "../windows/open-windows";

type Step = Parameters<typeof smallWindow>[0] & { close: () => void };
const arrow = courtMark("M14 4L2 16L14 28L17 25L10 18H30V14H10L17 7Z");

const LauncherStep = ({ step }: { step: Step }) => {
  useSmallWindow(smallWindow(step));
  return null;
};

const MatchStep = ({ step }: { step: Step }) => {
  useCountsAsOpen();
  useFrameSheet({
    place: "page",
    size: "tall",
    label: step.title,
    close: step.close,
    build: ({ width, height, look }) => {
      const kit = kitOf(look);
      const back = kit.iconButton(words.fragmentsPage.goBack, arrow, step.close, { kind: "quiet" });
      return smallWindow({ ...step, back, fullHeight: true }, look).dialog({
        width,
        height,
        phone: look.phone,
        seated: true,
      });
    },
  });
  return null;
};

const ShopWindow = ({ step }: { step: Step }) =>
  useIsMatchInFront() ? <MatchStep step={step} /> : <LauncherStep step={step} />;

export const shopWindow = (step: Step) => createElement(ShopWindow, { step });
