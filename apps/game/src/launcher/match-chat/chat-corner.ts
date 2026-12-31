import { useEffect } from "react";

import { framePlaces } from "@/three/game-ui/frame-places";
import { openGameView } from "@/three/game-ui/game-layers";
import { matchLook } from "@/three/game-ui/match-look";
import { kitOf } from "@/three/ui/ui-kit";
import { stack } from "@/three/ui/ui-node";

import { DOCKED_CHAT } from "../windows/chat-size";

const EDGE = 16;
const MOST_HEIGHT = 440;
const MOST_SHARE = 0.5;
const OPEN_HEIGHT = "--hud-chat-open";

export const ChatCorner = ({ open }: { open: boolean }) => {
  useEffect(() => {
    const { view, close } = openGameView("panel", kitOf(matchLook("blitz", false)).viewStyle);
    const show = () =>
      view.show((width, height) => {
        const space = {
          width: DOCKED_CHAT.match,
          height: framePlaces.partIn("sheet") ? DOCKED_CHAT.minimum : Math.min(MOST_HEIGHT, height * MOST_SHARE),
          look: matchLook("blitz", false),
        };
        return stack([framePlaces.partIn("chat")?.build(space)], {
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
    style.setProperty(OPEN_HEIGHT, `min(${MOST_HEIGHT}px, ${MOST_SHARE * 100}vh)`);
    return () => void style.removeProperty(OPEN_HEIGHT);
  }, [open]);
  return null;
};
