import "./aspect-race-canvas.css";

import { useEffect, useRef, useState } from "react";

import type { RaceDeep, RaceTowerEntry, TowerPlateAnchor } from "@/three/race/aspect-race-world";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { HudNotice } from "@/ui/design-system/kit/hud-elements";

import { canShowRaceScene, type ShownRaceScene, showRaceScene } from "./race-scene";

type AspectRaceCanvasSurface = "shell" | "shell-compact";

const SURFACE_CLASS: Record<AspectRaceCanvasSurface, string> = {
  shell: "race-stage race-stage--shell",
  "shell-compact": "race-stage race-stage--shell-compact",
};

const defaultAnchors = (standings: readonly RaceTowerEntry[]): TowerPlateAnchor[] =>
  standings.map((standing, index) => ({
    aspectId: standing.aspectId,
    leftPercent: ((index + 0.5) / Math.max(1, standings.length)) * 100,
    topPercent: 86,
  }));

const standingsSignature = (standings: readonly RaceTowerEntry[], finishHeight: number): string =>
  `${finishHeight}|${standings.map((entry) => `${entry.aspectId}:${entry.height}:${entry.finished ? 1 : 0}`).join(",")}`;

export function AspectRaceCanvas({
  standings,
  finishHeight,
  deep,
  surface,
}: {
  standings: readonly RaceTowerEntry[];
  finishHeight: number;
  deep: RaceDeep;
  surface: AspectRaceCanvasSurface;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const shownRef = useRef<ShownRaceScene | null>(null);
  const latestRef = useRef({ standings, finishHeight, deep });
  latestRef.current = { standings, finishHeight, deep };
  const signature = standingsSignature(standings, finishHeight);
  const syncedSignatureRef = useRef(signature);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [anchors, setAnchors] = useState<readonly TowerPlateAnchor[]>(() => defaultAnchors(standings));

  useEffect(() => {
    if (syncedSignatureRef.current === signature) return;
    syncedSignatureRef.current = signature;
    if (shownRef.current) {
      shownRef.current.setStandings(latestRef.current.standings, latestRef.current.finishHeight);
    } else {
      setAnchors(defaultAnchors(latestRef.current.standings));
    }
  }, [signature]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !canShowRaceScene()) return;
    let visible = true;
    const shown = showRaceScene(host, latestRef.current, {
      onAnchors: setAnchors,
      onReady: () => {
        setError(null);
        setReady(true);
      },
      onError: (cause) => setError(cause instanceof Error ? cause.message : String(cause)),
    });
    shownRef.current = shown;
    syncedSignatureRef.current = standingsSignature(latestRef.current.standings, latestRef.current.finishHeight);
    const syncActive = () => shown.setActive(visible && document.visibilityState === "visible");
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            visible = entries.some((entry) => entry.isIntersecting);
            syncActive();
          });
    observer?.observe(host);
    document.addEventListener("visibilitychange", syncActive);
    syncActive();

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", syncActive);
      shown.hide();
      shownRef.current = null;
    };
  }, []);

  const markSize = surface === "shell-compact" ? 18 : 22;

  return (
    <div
      ref={hostRef}
      data-race-stage
      data-race-surface={surface}
      data-ready={ready || undefined}
      data-error={error ? "true" : undefined}
      className={SURFACE_CLASS[surface]}
    >
      {error && (
        <div className="absolute inset-x-3 top-3 z-10">
          <HudNotice tone="bad" line={error} />
        </div>
      )}
      <div className="race-stage__plates" aria-hidden="true">
        {anchors.map((anchor) => (
          <span
            key={anchor.aspectId}
            className="race-stage__plate"
            style={{ left: `${anchor.leftPercent}%`, top: `${anchor.topPercent}%` }}
          >
            <AspectMark aspect={anchor.aspectId} size={markSize} decorative />
          </span>
        ))}
      </div>
    </div>
  );
}
