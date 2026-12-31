import { useCoveredBySheet } from "@/ui/layouts/match-sheet-slot";
import "./hud-header-layout.css";

import type { CompactLane } from "@/hooks/helpers/use-compact-hud";
import type { ReactNode } from "react";
import { words } from "@/ui/design-system/kit/words";

interface HudHeaderLayoutProps {
  lane: CompactLane | null;
  identity: ReactNode;
  clock: ReactNode;
  stock: ReactNode;
  viewControls: ReactNode;
  attention: ReactNode;
  settings: ReactNode;
}

/** Small screens keep status and navigation in two bounded rows, never in a horizontal scroller. */
export function HudHeaderLayout({
  lane,
  identity,
  clock,
  stock,
  viewControls,
  attention,
  settings,
}: HudHeaderLayoutProps) {
  const covered = useCoveredBySheet() === "phone";
  if (lane === null) {
    return (
      <header
        hidden={covered}
        aria-label={words.hud.gameControls}
        className="hud-topbar pointer-events-auto fixed inset-x-0 top-0 z-20 h-hud-header px-3"
      >
        <div className="hud-topbar__bay hud-topbar__bay--left">{identity}</div>
        <div className="hud-topbar__bay hud-topbar__bay--center">
          {clock}
          {viewControls && <div className="hud-topbar__switch">{viewControls}</div>}
        </div>
        <div className="hud-topbar__bay hud-topbar__bay--right">
          {attention}
          {settings}
        </div>
      </header>
    );
  }

  if (lane === "portrait") {
    return (
      <header
        hidden={covered}
        aria-label={words.hud.gameControls}
        className="pointer-events-none fixed inset-x-0 z-20 flex flex-col gap-1.5"
        style={{
          top: "max(0.5rem, env(safe-area-inset-top))",
          paddingLeft: "max(0.5rem, env(safe-area-inset-left))",
          paddingRight: "max(0.5rem, env(safe-area-inset-right))",
        }}
      >
        <div
          aria-label={words.hud.gameStatus}
          className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5"
        >
          <div className="min-w-0 overflow-hidden [&>span]:max-w-full">{identity}</div>
          <div className="shrink-0">{clock}</div>
          <div className="shrink-0">{settings}</div>
        </div>
        {stock}
        <div aria-label={words.hud.mapNavigation} className="flex w-full min-w-0 items-center justify-between gap-1.5">
          <div className="min-w-0">{viewControls}</div>
          <div className="shrink-0">{attention}</div>
        </div>
      </header>
    );
  }

  return (
    <header
      hidden={covered}
      aria-label={words.hud.gameControls}
      className="pointer-events-none fixed inset-x-0 z-20 flex items-start gap-1.5"
      style={{
        top: "max(0.5rem, env(safe-area-inset-top))",
        paddingLeft: "max(0.5rem, env(safe-area-inset-left))",
        paddingRight: "max(0.5rem, env(safe-area-inset-right))",
      }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div className="min-w-0 flex-1 [&>span]:max-w-full">{identity}</div>
        <div className="shrink-0">{clock}</div>
        <div className="shrink-0">{settings}</div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-1.5">
        {viewControls}
        {attention}
      </div>
      <div className="absolute left-0 top-full mt-1.5 pl-20">{stock}</div>
    </header>
  );
}
