import { useEffect, useRef } from "react";

import { useKeyboardHeightOn } from "@/hooks/use-keyboard-inset";
import { framePlaces, matchRailTop } from "@/three/game-ui/frame-places";
import { gameLayers, openGameView } from "@/three/game-ui/game-layers";
import { matchLook } from "@/three/game-ui/match-look";
import { kitOf } from "@/three/ui/ui-kit";
import { stack } from "@/three/ui/ui-node";

import { DOCKED_CHAT } from "../windows/chat-size";

const EDGE = 16;
const MOST_HEIGHT = 440;
const MOST_SHARE = 0.5;
const OPEN_HEIGHT = "--hud-chat-open";

export const ChatCorner = ({ open }: { open: boolean }) => {
  const opened = useRef<ReturnType<typeof openGameView> | null>(null);
  const keyboard = useKeyboardHeightOn(gameLayers);
  useEffect(() => {
    const corner = openGameView("panel", kitOf(matchLook("blitz", false)).viewStyle);
    opened.current = corner;
    return () => {
      corner.close();
      opened.current = null;
    };
  }, []);
  useEffect(() => {
    const show = () =>
      opened.current!.view.show((width, height) => {
        const tall = framePlaces.partIn("sheet") ? DOCKED_CHAT.minimum : Math.min(MOST_HEIGHT, height * MOST_SHARE);
        const space = {
          width: DOCKED_CHAT.match,
          height: keyboard > 0 ? Math.min(tall, height - keyboard - EDGE - matchRailTop(width)) : tall,
          look: matchLook("blitz", false),
        };
        return stack([framePlaces.partIn("chat")?.build(space)], {
          width,
          height,
          pad: [EDGE, EDGE, EDGE + keyboard, EDGE],
          align: "end",
          justify: "end",
        });
      });
    show();
    return framePlaces.follow(show);
  }, [keyboard]);
  useEffect(() => {
    if (!open) return;
    const { style } = document.documentElement;
    style.setProperty(OPEN_HEIGHT, `min(${MOST_HEIGHT}px, ${MOST_SHARE * 100}vh)`);
    return () => void style.removeProperty(OPEN_HEIGHT);
  }, [open]);
  return null;
};
