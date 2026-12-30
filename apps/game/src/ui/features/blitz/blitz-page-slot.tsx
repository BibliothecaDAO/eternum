import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";

import { useGameView } from "@/hooks/use-game-view";
import { framePlaces } from "@/three/game-ui/frame-places";
import { gameLayers } from "@/three/game-ui/game-layers";
import { column } from "@/three/ui/ui-node";

const NO_SLOT = { left: 0, top: 0, width: 0, height: 0 };

const useSlot = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState(NO_SLOT);
  useLayoutEffect(() => {
    const element = ref.current!;
    const measure = () => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const { scale } = gameLayers;
      setSlot({ left: left / scale, top: top / scale, width: width / scale, height: height / scale });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return { ref, slot };
};

export const BlitzPageSlot = ({ desktop }: { desktop: boolean }) => {
  const { ref, slot } = useSlot();
  const [, partChanged] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    return framePlaces.follow(partChanged);
  }, []);
  useGameView("panel", "blitz", (look, page) =>
    column(
      [
        slot.width > 0 &&
          column([framePlaces.partIn("sheet")?.build({ width: slot.width, height: slot.height, look })], {
            width: slot.width,
            height: slot.height,
            justify: desktop ? "start" : "end",
          }),
      ],
      { ...page, pad: [slot.top, 0, 0, slot.left], align: "start" },
    ),
  );
  return <div ref={ref} className={desktop ? "h-screen max-h-full w-full" : "h-hud-phone-sheet max-h-full w-full"} />;
};
