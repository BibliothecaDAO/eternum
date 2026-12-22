import { mountInterfaceOn } from "@/three/game-ui/interface-page";
import { HUD_COLORS } from "@/tokens";
import { useEffect, useRef } from "react";

export const DrawnGround = ({ lab }: { lab: string }) => {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mounting = mountInterfaceOn(page.current!, HUD_COLORS.ground).catch((cause: unknown) =>
      console.error("interface_page_failed", { cause }),
    );
    return () => void mounting.then((unmount) => unmount?.());
  }, []);
  return <div ref={page} data-lab={lab} className="fixed inset-0" />;
};
