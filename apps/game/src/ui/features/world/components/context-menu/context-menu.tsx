import { useUIStore } from "@/hooks/store/use-ui-store";
import type { ContextMenuAction, ContextMenuState } from "@/types/context-menu";
import { HudMenu } from "@/ui/design-system/kit/hud-elements";

import { useEffect, useRef } from "react";
import { words } from "@/ui/design-system/kit/words";

const MENU_WIDTH_PX = 240;
const VIEWPORT_MARGIN_PX = 8;
const ROW_HEIGHT_PX = 32;

export const ContextMenu = () => {
  const menu = useUIStore((state) => state.contextMenu);
  const close = useUIStore((state) => state.closeContextMenu);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (frame.current && event.target instanceof Node && frame.current.contains(event.target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [close, menu]);

  if (!menu) return null;
  const select = (action: ContextMenuAction) => {
    if (action.disabled) return;
    close();
    action.onSelect();
  };

  return (
    <div
      ref={frame}
      className="pointer-events-auto fixed z-hud-menu"
      style={{ ...menuSpot(menu), width: MENU_WIDTH_PX }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <HudMenu
        aria-label={menu.title ?? words.tilePanel.actions}
        head={menu.title ? { title: menu.title, place: menu.subtitle } : undefined}
        items={menu.actions.map((action) => ({
          label: action.label,
          hint: action.hint,
          disabled: action.disabled,
          lead:
            action.iconComponent ?? (action.icon ? <img src={action.icon} alt="" width={16} height={16} /> : undefined),
          onSelect: () => select(action),
        }))}
      />
    </div>
  );
};

const menuSpot = ({ position, title, actions }: ContextMenuState) => {
  const height = (actions.length + (title ? 1 : 0)) * ROW_HEIGHT_PX;
  return {
    left: Math.max(VIEWPORT_MARGIN_PX, Math.min(position.x, window.innerWidth - MENU_WIDTH_PX - VIEWPORT_MARGIN_PX)),
    top: Math.max(VIEWPORT_MARGIN_PX, Math.min(position.y, window.innerHeight - height - VIEWPORT_MARGIN_PX)),
  };
};
