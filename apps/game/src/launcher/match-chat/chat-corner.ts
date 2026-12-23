import { useEffect } from "react";

import { framePlaces } from "@/three/game-ui/frame-places";
import { openGameView } from "@/three/game-ui/game-layers";
import { hudLook } from "@/three/ui/hud-look";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { column, stack } from "@/three/ui/ui-node";

const WIDTH = 384;
const EDGE = 16;
const GAP = 12;
const MOST_HEIGHT = 440;
const MOST_SHARE = 0.5;
const OPEN_HEIGHT = "--hud-chat-open";

export const ChatCorner = ({ open }: { open: boolean }) => {
  useEffect(() => {
    const look = hudLook("blitz", false);
    const { view, close } = openGameView("panel", VIEW_STYLE);
    const show = () =>
      view.show((width, height) => {
        const space = { width: WIDTH, height: Math.min(MOST_HEIGHT, height * MOST_SHARE), look };
        const parts = [framePlaces.partIn("chat")?.build(space), framePlaces.partIn("chatStrip")?.build(space)];
        return stack([column(parts, { width: WIDTH, gap: GAP })], {
          width,
          height,
          pad: [EDGE, EDGE, EDGE, EDGE],
          align: "end",
          justify: "end",
        });
      });
    show();
    const stop = framePlaces.follow(show);
    return () => {
      stop();
      close();
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const { style } = document.documentElement;
    style.setProperty(OPEN_HEIGHT, `min(${MOST_HEIGHT + GAP}px, ${MOST_SHARE * 100}vh)`);
    return () => void style.removeProperty(OPEN_HEIGHT);
  }, [open]);
  return null;
};
