import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { orders } from "@bibliothecadao/types";
import {
  DEFAULT_HEADGEAR,
  HEADGEARS,
  RESTING_CLIP,
  type Headgear,
} from "@/three/characters/clip-troops/clip-troop-actor";
import { SIDE_HEX, type Side } from "@/tokens";
import {
  DEFAULT_CLOTH_COLOR,
  DEFAULT_SHIELD_ORDER,
  mountTroopClipsLab,
  type TroopClipsHandle,
  type TroopClipsStats,
} from "./troop-clips-renderer";
import "./troop-clips-view.css";

const STATS_REFRESH_MS = 500;

/** The rigged troops delivered with their own animation clips, side by side, each playing the clip picked. */
export function TroopClipsView() {
  const isCapture = new URLSearchParams(useLocation().search).get("capture") === "1";
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<TroopClipsHandle | null>(null);
  const [clips, setClips] = useState<readonly string[]>([]);
  const [playing, setPlaying] = useState(RESTING_CLIP);
  const [headgear, setHeadgear] = useState<Headgear>(DEFAULT_HEADGEAR);
  const [shieldOrder, setShieldOrder] = useState<number | null>(DEFAULT_SHIELD_ORDER);
  const [clothColor, setClothColor] = useState(DEFAULT_CLOTH_COLOR);
  const [stats, setStats] = useState<TroopClipsStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void mountTroopClipsLab(stageRef.current!, controller.signal, () => setPlaying(RESTING_CLIP))
      .then((handle) => {
        if (controller.signal.aborted) return handle.dispose();
        rendererRef.current = handle;
        setClips(handle.clips);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
      });
    const statsTimer = window.setInterval(() => setStats(rendererRef.current?.getStats() ?? null), STATS_REFRESH_MS);
    return () => {
      window.clearInterval(statsTimer);
      controller.abort();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  const play = (clip: string) => {
    setPlaying(clip);
    rendererRef.current?.play(clip);
  };

  const wear = (choice: Headgear) => {
    setHeadgear(choice);
    rendererRef.current?.wear(choice);
  };

  const emblazon = (orderId: number | null) => {
    setShieldOrder(orderId);
    rendererRef.current?.emblazon(orderId);
  };

  const dye = (color: string) => {
    setClothColor(color);
    rendererRef.current?.dye(color);
  };

  return (
    <div className="troop-clips" data-troop-clips-ready={clips.length > 0}>
      <div ref={stageRef} className="troop-clips-stage" />
      {!isCapture && (
        <div className="troop-clips-bar">
          {clips.map((clip) => (
            <button key={clip} type="button" aria-pressed={clip === playing} onClick={() => play(clip)}>
              {clip}
            </button>
          ))}
          {HEADGEARS.map((choice) => (
            <button key={choice} type="button" aria-pressed={choice === headgear} onClick={() => wear(choice)}>
              {choice}
            </button>
          ))}
          <select
            aria-label="Shield emblem"
            value={shieldOrder ?? ""}
            onChange={(event) => emblazon(event.target.value === "" ? null : Number(event.target.value))}
          >
            <option value="">no emblem</option>
            {orders.map((order) => (
              <option key={order.orderId} value={order.orderId}>
                {order.orderName}
              </option>
            ))}
          </select>
          {(Object.keys(SIDE_HEX) as Side[]).map((side) => (
            <button
              key={side}
              type="button"
              aria-pressed={SIDE_HEX[side] === clothColor}
              onClick={() => dye(SIDE_HEX[side])}
            >
              {side}
            </button>
          ))}
          <input
            type="color"
            aria-label="Cloth colour"
            value={clothColor}
            onChange={(event) => dye(event.target.value)}
          />
          {stats && (
            <span>
              {stats.drawCalls} draws · {stats.triangles.toLocaleString()} tris
            </span>
          )}
        </div>
      )}
      {error && <div className="troop-clips-error">{error}</div>}
    </div>
  );
}
