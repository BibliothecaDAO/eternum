import { MAP_GROUND_LINE } from "@/tokens";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { HexMarker } from "@/ui/design-system/hex-marker";
import { minimapMarkersView } from "./minimap-markers";
import { WORLDMAP_CAMERA_ZOOM } from "@/three/scenes/worldmap-camera-view-profile";
import { readCameraView, subscribeCameraView } from "@/three/scenes/worldmap-camera-view";
import { useFactView } from "@/hooks/use-fact-view";
import { groundColor } from "@/three/managers/biome-colors";
import { FELT_CENTER } from "@/ui/config";
import { hasTileOccupier, isTileOccupierStructure } from "@bibliothecadao/eternum";
import { HexPosition, TileOccupier } from "@bibliothecadao/types";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement,
  type WheelEvent,
} from "react";
import {
  type MinimapTile,
  HEX_SIZE,
  offsetToPixel,
  moveCameraTo,
  zoomCameraBy,
  tilesInWindow,
  tilesMiddle,
  resolveTileMarker,
  type MinimapLook,
  LOOKS,
  type Framing,
  groundToPixel,
  scaleAt,
  framingFor,
  boxOf,
  type TileWindow,
  windowAround,
  windowHolds,
  viewOrigin,
} from "./minimap-plan";

const getOccupierColor = (tile: MinimapTile) => {
  const type = tile.occupier_type ?? 0;
  if (!hasTileOccupier(type)) return null;
  if (type === TileOccupier.Spire) return "#67e8f9";
  const isStructure = isTileOccupierStructure(type);
  return isStructure ? "#22d3ee" : "#f97316";
};

interface HexMinimapProps {
  tiles: readonly MinimapTile[];
  selectedHex: HexPosition | null;
  cameraTargetHex: HexPosition | null;
  look?: MinimapLook;
}

export const HexMinimap = ({ tiles, selectedHex, cameraTargetHex, look = "classic" }: HexMinimapProps) => {
  const { terrainOpacity } = LOOKS[look];
  const svgRef = useRef<SVGSVGElement | null>(null);
  const markers = useFactView(minimapMarkersView);
  const viewportRef = useRef({ width: 320, height: 320 });
  // The origin the camera's view is drawn around: the tiles are placed about the same one.
  const [origin, setOrigin] = useState(() => viewOrigin(readCameraView()));

  /** Before the camera first tells what it sees (another scene first, the lab): its hex, else the selection, else the map. */
  const fallback = useMemo((): Framing => {
    const targetHex = cameraTargetHex ?? selectedHex;
    if (targetHex) {
      const center = offsetToPixel(targetHex.col - FELT_CENTER(), targetHex.row - FELT_CENTER());
      return { ...center, scale: scaleAt(WORLDMAP_CAMERA_ZOOM.defaultDistance, look) };
    }
    return { ...tilesMiddle(tiles, origin), scale: scaleAt(WORLDMAP_CAMERA_ZOOM.defaultDistance, look) };
  }, [cameraTargetHex, selectedHex, tiles, origin, look]);
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;

  const framingRef = useRef<Framing>(fallback);
  // The first render already draws the tiles about the camera's view (or the fallback), before any layout.
  const [tileWindow, setTileWindow] = useState<TileWindow>(() => {
    const view = readCameraView();
    return windowAround(boxOf(view ? framingFor(view, look) : fallback, viewportRef.current));
  });
  const tileWindowRef = useRef(tileWindow);

  /**
   * Frames the minimap on the camera, written straight to the SVG so it moves in the frame the camera does; the tiles
   * render again only once the framing leaves their window.
   */
  const draw = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const view = readCameraView();
    const viewport = viewportRef.current;
    const framing = view ? framingFor(view, look) : fallbackRef.current;
    framingRef.current = framing;
    const box = boxOf(framing, viewport);
    svg.setAttribute("viewBox", `${box.minX} ${box.minY} ${box.width} ${box.height}`);
    if (!windowHolds(tileWindowRef.current, box)) {
      const next = windowAround(box);
      tileWindowRef.current = next;
      setTileWindow(next);
    }
  }, [look]);

  useLayoutEffect(draw);

  useEffect(() => {
    return subscribeCameraView((view) => {
      const next = viewOrigin(view);
      setOrigin((current) => (current.col === next.col && current.row === next.row ? current : next));
      draw();
    });
  }, [draw]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      viewportRef.current = { width: rect.width, height: rect.height };
      draw();
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [draw]);

  const cameraMoveRafRef = useRef<number | null>(null);
  const pendingCameraMoveRef = useRef<{ x: number; y: number } | null>(null);
  const scheduleCameraMove = useCallback((centerX: number, centerY: number) => {
    pendingCameraMoveRef.current = { x: centerX, y: centerY };
    if (cameraMoveRafRef.current !== null) return;
    cameraMoveRafRef.current = requestAnimationFrame(() => {
      cameraMoveRafRef.current = null;
      const pending = pendingCameraMoveRef.current;
      if (!pending) return;
      pendingCameraMoveRef.current = null;
      moveCameraTo(pending.x, pending.y);
    });
  }, []);

  const visibleTiles = useMemo(() => tilesInWindow(tiles, origin, tileWindow), [tiles, origin, tileWindow]);

  const mode = useGameModeConfig();
  const getTileMarker = useCallback(
    (tile: MinimapTile) => resolveTileMarker(tile, markers, mode.id),
    [markers, mode.id],
  );

  const tileElements = useMemo(() => {
    const terrain: ReactElement[] = [];
    const overlays: ReactElement[] = [];
    for (const { tile, points, pixel } of visibleTiles) {
      const key = `${tile.col}:${tile.row}`;
      const fill = groundColor(tile.biome);
      terrain.push(
        <g key={key}>
          <polygon
            points={points}
            fill={fill}
            stroke={MAP_GROUND_LINE}
            strokeWidth={0.6}
            fillOpacity={terrainOpacity}
          />
        </g>,
      );
      const marker = getTileMarker(tile);
      if (marker) {
        overlays.push(<HexMarker key={`m:${key}`} {...marker} x={pixel.x} y={pixel.y} radius={HEX_SIZE} />);
      } else {
        const occupierColor = getOccupierColor(tile);
        if (occupierColor) {
          overlays.push(
            <circle
              key={`o:${key}`}
              cx={pixel.x}
              cy={pixel.y}
              r={HEX_SIZE * 0.45}
              fill={occupierColor}
              stroke="#0f0a07"
              strokeWidth={0.8}
            />,
          );
        }
      }
    }
    return [...terrain, ...overlays];
  }, [visibleTiles, getTileMarker, terrainOpacity]);

  /** A drag moves the camera's target with the pointer; the minimap follows the camera as it moves. */
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startTarget: { x: number; y: number };
    scale: number;
    moved: boolean;
  } | null>(null);

  const handlePointerDown = useCallback((e: PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    svgRef.current.setPointerCapture(e.pointerId);
    const view = readCameraView();
    const framing = framingRef.current;
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startTarget: view ? groundToPixel(view.target) : { x: framing.x, y: framing.y },
      scale: framing.scale,
      moved: false,
    };
  }, []);

  const handlePointerMove = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.preventDefault();
      const dx = (e.clientX - drag.startClientX) / drag.scale;
      const dy = (e.clientY - drag.startClientY) / drag.scale;
      if (!drag.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        drag.moved = true;
      }
      if (drag.moved) {
        scheduleCameraMove(drag.startTarget.x - dx, drag.startTarget.y - dy);
      }
    },
    [scheduleCameraMove],
  );

  const endDrag = useCallback((e: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      svgRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // no-op
    }
  }, []);

  const handleWheel = useCallback((e: WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    zoomCameraBy(e.deltaY);
  }, []);

  useEffect(() => {
    return () => {
      // StrictMode and Fast Refresh replay effects while preserving refs. A cancelled handle must not
      // keep the next effect from scheduling its animation.
      if (cameraMoveRafRef.current !== null) cancelAnimationFrame(cameraMoveRafRef.current);
      cameraMoveRafRef.current = null;
      pendingCameraMoveRef.current = null;
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      className="absolute inset-0 h-full w-full touch-none select-none"
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={endDrag}
    >
      {tileElements}
    </svg>
  );
};
