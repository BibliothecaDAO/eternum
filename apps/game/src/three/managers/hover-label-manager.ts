import { HexPosition, ID } from "@bibliothecadao/types";

interface HoverLabelEntity {
  id: ID;
}

type HoverLabelController = {
  show: (entityId: ID) => boolean;
  hide: (entityId: ID) => void;
  hideAll?: () => void;
};

type HoverLabelControllers = {
  army?: HoverLabelController;
  structure?: HoverLabelController;
};

export type HoverLabelType = keyof HoverLabelControllers;

type HexagonEntities = {
  army?: HoverLabelEntity;
  structure?: HoverLabelEntity;
};

interface ReconcileHoveredHexLabelsOptions {
  retryActiveLabels?: boolean;
}

export interface HoverLabelReconcileResult {
  resolvedAnyEntity: boolean;
  shownAnyLabel: boolean;
  missingTypes: HoverLabelType[];
  activeLabelCount: number;
}

interface ToggleLabelResult {
  resolvedEntity: boolean;
  shown: boolean;
  missingType?: HoverLabelType;
}

/**
 * Manager responsible for creating and disposing of CSS labels as the pointer moves across hexes.
 * Labels now exist only while a player is actively hovering a tile. The concrete entity managers
 * supply the show/hide handlers so we can delegate the actual DOM work to them.
 */
export class HoverLabelManager {
  private readonly controllers: HoverLabelControllers;
  private readonly getHexagonEntity: (hexCoords: HexPosition) => HexagonEntities;

  private currentHoveredHex: HexPosition | null = null;
  private activeLabels: Partial<Record<HoverLabelType, ID>> = {};
  private foundOnArrival: ReadonlySet<ID | undefined> = new Set();

  constructor(controllers: HoverLabelControllers, getHexagonEntityFn: (hexCoords: HexPosition) => HexagonEntities) {
    this.controllers = controllers;
    this.getHexagonEntity = getHexagonEntityFn;
  }

  /**
   * Handle mouse hover over a hex. Creates labels for entities present on the tile and
   * tears down labels from the previously hovered tile.
   */
  onHexHover(hexCoords: HexPosition): HoverLabelReconcileResult {
    if (this.isCurrentHoveredHex(hexCoords)) return this.refreshCurrentHover();

    this.currentHoveredHex = hexCoords;
    const found = this.getHexagonEntity(hexCoords);
    this.foundOnArrival = new Set([found.army?.id, found.structure?.id]);
    return this.reconcileHoveredHexLabels(found);
  }

  public reconcileHexHover(hexCoords: HexPosition): HoverLabelReconcileResult {
    if (!this.isCurrentHoveredHex(hexCoords)) {
      return this.onHexHover(hexCoords);
    }

    return this.refreshCurrentHover();
  }

  public refreshCurrentHover(): HoverLabelReconcileResult {
    if (!this.currentHoveredHex) {
      return this.buildReconcileResult([]);
    }

    return this.reconcileHoveredHexLabels(this.getHexagonEntity(this.currentHoveredHex), { retryActiveLabels: true });
  }

  /**
   * Handle mouse leaving the grid. All active labels are removed.
   */
  onHexLeave(): void {
    (Object.keys(this.activeLabels) as HoverLabelType[]).forEach((type) => {
      const activeId = this.activeLabels[type];
      if (activeId !== undefined) {
        this.controllers[type]?.hide(activeId);
      }
      delete this.activeLabels[type];
    });

    this.currentHoveredHex = null;
  }

  public hasActiveLabels(): boolean {
    return this.getActiveLabelCount() > 0;
  }

  public getActiveLabelCount(): number {
    return Object.keys(this.activeLabels).length;
  }

  /**
   * Release all held label references. Safe to call multiple times.
   */
  dispose(): void {
    this.onHexLeave();
  }

  private isCurrentHoveredHex(hexCoords: HexPosition): boolean {
    return (
      this.currentHoveredHex !== null &&
      this.currentHoveredHex.col === hexCoords.col &&
      this.currentHoveredHex.row === hexCoords.row
    );
  }

  private reconcileHoveredHexLabels(
    { army, structure }: HexagonEntities,
    options?: ReconcileHoveredHexLabelsOptions,
  ): HoverLabelReconcileResult {
    const pointedAt = (entity: HoverLabelEntity | undefined) =>
      entity && this.foundOnArrival.has(entity.id) ? entity.id : undefined;
    // Army and structure plates open in the map's one plate slot: a tile opens one, the army standing on it first, so
    // nothing else resolved there can close it.
    const results = [
      this.toggleLabel("army", pointedAt(army), options),
      this.toggleLabel("structure", army ? undefined : pointedAt(structure), options),
    ];
    return this.buildReconcileResult(results);
  }

  private toggleLabel(
    type: HoverLabelType,
    entityId?: ID,
    options?: ReconcileHoveredHexLabelsOptions,
  ): ToggleLabelResult {
    const controller = this.controllers[type];
    if (entityId === undefined || !controller) {
      this.hideActiveLabel(type);
      return {
        resolvedEntity: entityId !== undefined,
        shown: false,
        missingType: entityId === undefined ? undefined : type,
      };
    }

    const isActive = this.activeLabels[type] === entityId;
    if (isActive && !options?.retryActiveLabels) return { resolvedEntity: true, shown: true };
    if (!isActive) this.hideActiveLabel(type);

    if (!controller.show(entityId)) {
      this.hideActiveLabel(type);
      return { resolvedEntity: true, shown: false, missingType: type };
    }
    this.activeLabels[type] = entityId;
    return { resolvedEntity: true, shown: true };
  }

  private hideActiveLabel(type: HoverLabelType): void {
    const activeId = this.activeLabels[type];
    if (activeId !== undefined) this.controllers[type]?.hide(activeId);
    delete this.activeLabels[type];
  }

  private buildReconcileResult(results: ToggleLabelResult[]): HoverLabelReconcileResult {
    return {
      activeLabelCount: this.getActiveLabelCount(),
      missingTypes: results.flatMap((result) => (result.missingType ? [result.missingType] : [])),
      resolvedAnyEntity: results.some((result) => result.resolvedEntity),
      shownAnyLabel: results.some((result) => result.shown),
    };
  }
}
