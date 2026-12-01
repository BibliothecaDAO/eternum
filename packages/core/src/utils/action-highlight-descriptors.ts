import type { ActionPath } from "./action-paths";

export type ActionHighlightKind = "route" | "destination" | "frontier" | "support" | "attack" | "create-army";

export interface ActionHighlightDescriptor {
  hex: { col: number; row: number };
  actionType: ActionPath["actionType"];
  kind: ActionHighlightKind;
  isEndpoint: boolean;
  isSharedRoute: boolean;
  pathDepth: number;
}

type HighlightAccumulator = {
  descriptor: ActionHighlightDescriptor;
  occurrences: number;
};

function resolveHighlightKind(actionType: ActionPath["actionType"], isEndpoint: boolean): ActionHighlightKind {
  if (!isEndpoint) {
    return "route";
  }

  switch (actionType) {
    case "explore":
      return "frontier";
    case "attack":
      return "attack";
    case "help":
      return "support";
    case "create_army":
      return "create-army";
    default:
      return "destination";
  }
}

function shouldPromoteDescriptor(
  current: ActionHighlightDescriptor,
  nextActionType: ActionPath["actionType"],
  nextIsEndpoint: boolean,
): boolean {
  if (nextIsEndpoint && !current.isEndpoint) {
    return true;
  }

  if (nextIsEndpoint !== current.isEndpoint) {
    return false;
  }

  if (current.actionType === "move" && nextActionType !== "move") {
    return true;
  }

  return false;
}

export function resolveActionHighlightDescriptors(
  paths: Iterable<ActionPath[]>,
  feltCenter: number,
): ActionHighlightDescriptor[] {
  const byColumn = new Map<number, Map<number, HighlightAccumulator>>();
  const descriptors: HighlightAccumulator[] = [];

  for (const path of paths) {
    const last = path.length - 1;
    for (let index = 1; index <= last; index++) {
      const step = path[index];
      const col = step.hex.col - feltCenter;
      const row = step.hex.row - feltCenter;
      const isEndpoint = index === last;
      let column = byColumn.get(col);
      if (!column) byColumn.set(col, (column = new Map()));
      const existing = column.get(row);
      if (!existing) {
        const added: HighlightAccumulator = {
          descriptor: {
            hex: { col, row },
            actionType: step.actionType,
            kind: resolveHighlightKind(step.actionType, isEndpoint),
            isEndpoint,
            isSharedRoute: false,
            pathDepth: index,
          },
          occurrences: 1,
        };
        column.set(row, added);
        descriptors.push(added);
        continue;
      }

      existing.occurrences += 1;
      existing.descriptor.isSharedRoute = true;
      existing.descriptor.pathDepth = Math.min(existing.descriptor.pathDepth, index);

      if (shouldPromoteDescriptor(existing.descriptor, step.actionType, isEndpoint)) {
        existing.descriptor.actionType = step.actionType;
        existing.descriptor.kind = resolveHighlightKind(step.actionType, isEndpoint);
        existing.descriptor.isEndpoint = isEndpoint;
      }
    }
  }

  return descriptors.map(({ descriptor, occurrences }) => ({
    ...descriptor,
    isSharedRoute: occurrences > 1,
  }));
}
