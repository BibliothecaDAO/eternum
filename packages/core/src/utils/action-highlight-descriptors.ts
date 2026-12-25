import type { ActionPath } from "./action-paths";

export interface ActionHighlightDescriptor {
  hex: { col: number; row: number };
  actionType: ActionPath["actionType"];
}

interface LitStep {
  descriptor: ActionHighlightDescriptor;
  isEndpoint: boolean;
}

function tellsMoreThan(shown: LitStep, actionType: ActionPath["actionType"], isEndpoint: boolean): boolean {
  if (isEndpoint !== shown.isEndpoint) return isEndpoint;
  return shown.descriptor.actionType === "move" && actionType !== "move";
}

export function resolveActionHighlightDescriptors(
  paths: Iterable<ActionPath[]>,
  feltCenter: number,
): ActionHighlightDescriptor[] {
  const lit = new Map<string, LitStep>();
  for (const path of paths) {
    const last = path.length - 1;
    for (let index = 1; index <= last; index++) {
      const { hex, actionType } = path[index];
      const [col, row] = [hex.col - feltCenter, hex.row - feltCenter];
      const isEndpoint = index === last;
      const key = `${col},${row}`;
      const shown = lit.get(key);
      if (!shown || tellsMoreThan(shown, actionType, isEndpoint))
        lit.set(key, { descriptor: { hex: { col, row }, actionType }, isEndpoint });
    }
  }
  return [...lit.values()].map(({ descriptor }) => descriptor);
}
