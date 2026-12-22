import { useEffect, useState } from "react";

import { hudScaleFor } from "@/three/game-ui/hud-scale";

export const useHudScale = (): number => {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const follow = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", follow);
    return () => window.removeEventListener("resize", follow);
  }, []);
  return hudScaleFor(size.width, size.height);
};
