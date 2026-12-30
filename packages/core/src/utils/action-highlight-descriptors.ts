import type { ActionPath } from "./action-paths";

export interface ActionHighlightDescriptor {
  hex: { col: number; row: number };
  actionType: ActionPath["actionType"];
  via?: "single" | "shared";
}

export function resolveActionHighlightDescriptors(
  paths: Iterable<ActionPath[]>,
  feltCenter: number,
): ActionHighlightDescriptor[] {
  const lit = new Map<string, ActionHighlightDescriptor>();
  for (const path of paths) {
    const last = path.length - 1;
    for (let index = 1; index <= last; index++) {
      const { hex, actionType } = path[index];
      const [col, row] = [hex.col - feltCenter, hex.row - feltCenter];
      const isEndpoint = index === last;
      const key = `${col},${row}`;
      const shown = lit.get(key);
      if (!shown) {
        lit.set(key, isEndpoint ? { hex: { col, row }, actionType } : { hex: { col, row }, actionType, via: "single" });
      } else if (isEndpoint && (shown.via || shown.actionType === "move")) {
        lit.set(key, { hex: shown.hex, actionType });
      } else if (shown.via) {
        shown.via = "shared";
        if (shown.actionType === "move") shown.actionType = actionType;
      }
    }
  }
  return [...lit.values()];
}
