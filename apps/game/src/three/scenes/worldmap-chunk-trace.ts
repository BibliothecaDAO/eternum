import { appendConsoleFields } from "@/utils/console-message";

export type WorldmapChunkTraceEvent =
  | "scene_created"
  | "chunk_activated"
  | "chunk_deactivated"
  | "chunk_transition_noop"
  | "mouse_chunk_enter"
  | "mouse_chunk_leave"
  | "projection_tiles_synced"
  | "chunk_presentation_timeout"
  | "chunk_transition_hard_timeout"
  | "terrain_shell_started"
  | "terrain_shell_committed"
  | "terrain_shell_replaced"
  | "terrain_composite_rebuilt"
  | "terrain_source_ready"
  | "terrain_page_complete"
  | "terrain_window_converged"
  | "terrain_first_complete_page_rendered"
  | "terrain_window_fully_rendered"
  | "terrain_shell_stale_dropped"
  | "visual_window_resolved"
  | "visual_page_queued"
  | "visual_page_built"
  | "visual_page_committed"
  | "visual_page_replaced"
  | "visual_page_evicted"
  | "visual_page_stale_dropped"
  | "visual_page_live_tile_invalidated"
  | "visual_page_budget_exhausted"
  | "chunk_recovery_scheduled"
  | "chunk_recovery_executed"
  | "army_authoritative_sweep"
  | "army_authoritative_sweep_slow";

const readConsoleField = (value: unknown): string | number | boolean | bigint | null | undefined => {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return value;
  }
  return undefined;
};

export function formatWorldmapChunkWarning(
  event: WorldmapChunkTraceEvent,
  details: Readonly<Record<string, unknown>>,
): string {
  const fields = Object.fromEntries(Object.entries(details).map(([name, value]) => [name, readConsoleField(value)]));
  return appendConsoleFields(`[WorldmapChunk] ${event}`, fields);
}
