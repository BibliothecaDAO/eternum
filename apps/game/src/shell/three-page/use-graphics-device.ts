import { useCallback, useEffect, useRef, useState } from "react";

import type { RendererActiveMode } from "@/three/renderer-backend";
import { hrefAfterDeviceLoss, whenSeen } from "@/three/renderer-device-loss-recovery";

export const useGraphicsDevice = () => {
  const [device, setDevice] = useState(() => ({ href: window.location.href }));
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const replace = useCallback(
    (lostMode: RendererActiveMode) =>
      whenSeen(document, () => {
        if (shown.current) setDevice(({ href }) => ({ href: hrefAfterDeviceLoss(lostMode, href) }));
      }),
    [],
  );
  return { device, replace };
};
