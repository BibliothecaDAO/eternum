import {
  blitzMapBounds,
  configManager,
  getBlockTimestamp,
  mapDay,
  readDefaultTick,
  readExpeditionRules,
} from "@bibliothecadao/eternum";
import {
  deepCenter,
  deepDayAt,
  deepMapSize,
  deepGateTiles,
  viewerAspects,
  type NativeFactStore,
} from "@bibliothecadao/eternum/game-client";
import { aspects, type AspectId } from "@bibliothecadao/types";
import { accountAddress } from "@/hooks/store/use-account-store";
import { afterFrameIsDrawn } from "@/utils/frame-or-timeout";
import { SIDE_HEX } from "@/tokens";
import { FELT_CENTER } from "@/ui/config";
import { Group, type Material, Mesh, Object3D, type Scene } from "three";
import { createDeepGates, DEEP_GATE_HEIGHT, paintDeepGateSide } from "../structures/deep-gate-kit";
import { placeDeepFloor } from "../terrain/deep-floor-material";
import { createRingLines, MAP_RINGS, placeMapRings } from "../terrain/map-rings";
import { placeBlitzEdge, BLITZ_EDGE } from "../terrain/blitz-edge";
import { placePositionOnTerrain, type TerrainSurface } from "../terrain/terrain-surface";
import { getWorldPositionForHex } from "../utils";
import { publishMapSelection } from "@/observability/map-selection";
import type { PipelineCompiler } from "../pipeline-compiler";
import { isWithinWorldOriginReach, subscribeWorldOrigin } from "../world-origin";

export const DEEP_GATEWAY_HEIGHT = DEEP_GATE_HEIGHT + 0.25;

export class DeepArenaManager {
  private readonly group = new Group();
  private readonly ringLines = createRingLines();
  private readonly gates: Record<AspectId, Group>;
  private warming?: Promise<void>;
  private readonly unsubscribeStore: () => void;
  private readonly unsubscribeOrigin: () => void;
  private destroyed = false;
  private ownAspects: ReadonlySet<number> = new Set();
  private dayTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly scene: Scene,
    private readonly store: NativeFactStore,
    private readonly terrain: TerrainSurface,
    private readonly compilePipelines: PipelineCompiler = async () => {},
  ) {
    this.group.name = "deep-arena";
    this.group.visible = false;
    this.gates = Object.fromEntries(aspects.map(({ id }) => [id, gateSlot(id)])) as Record<AspectId, Group>;
    this.group.add(...Object.values(this.gates));
    scene.add(this.group, this.ringLines);
    this.unsubscribeStore = store.subscribe((changes) => {
      if (
        !changes.length ||
        changes.some(
          ({ model }) =>
            model === "DeepDay" ||
            model === "DeepRules" ||
            model === "SettlementRules" ||
            model === "HomeAspect" ||
            model === "SliceRules" ||
            model === "GameRegistry" ||
            model === "TileOccupancy",
        )
      )
        this.place();
    });
    this.unsubscribeOrigin = subscribeWorldOrigin(() => this.place());
    this.place();
  }

  public destroy(): void {
    this.destroyed = true;
    clearTimeout(this.dayTimer);
    this.unsubscribeStore();
    this.unsubscribeOrigin();
    this.scene.remove(this.group, this.ringLines);
    disposeObjectTree(this.group);
    disposeObjectTree(this.ringLines);
  }

  get gatesReady(): Promise<void> | undefined {
    return this.group.visible ? this.warming : undefined;
  }

  prepareGates(): Promise<void> {
    this.warming ??= this.buildGates();
    return this.warming;
  }

  private async buildGates(): Promise<void> {
    const models = new Group();
    const gates = [];
    try {
      if (!this.group.visible) await afterFrameIsDrawn();
      for (const gate of createDeepGates()) {
        models.add(gate.model);
        gates.push(gate);
        if (!this.group.visible) await afterFrameIsDrawn();
        if (this.destroyed) return;
      }
      await this.compilePipelines(models, this.scene);
      if (this.destroyed) return;
      for (const { aspect, model } of gates) {
        this.gates[aspect].add(model);
        paintDeepGateSide(model, this.ownAspects.has(aspect) ? SIDE_HEX.own : null);
      }
    } catch (error) {
      if (!this.destroyed) console.error("[DeepArenaManager] Failed to warm up gates", error);
    } finally {
      disposeObjectTree(models);
    }
  }

  private place(): void {
    clearTimeout(this.dayTimer);
    const gameId = configManager.getActiveGameId();
    placeMapRings(MAP_RINGS, this.ringLines, readExpeditionRules(this.store, gameId));
    placeBlitzEdge(BLITZ_EDGE, blitzMapBounds(this.store, gameId));
    const known = readDefaultTick();
    if (known === undefined || !this.store.absenceKnown("DeepRules", { game_id: gameId }).known) return;
    const rules = this.store.get("DeepRules", { game_id: gameId });
    const calendar = rules && readExpeditionRules(this.store, gameId);
    const now = getBlockTimestamp().currentBlockTimestamp;
    const today = calendar && mapDay(calendar, now);
    const size = deepMapSize(this.store, gameId);
    const active = rules && calendar && today && size !== undefined ? { rules, calendar, today, size } : undefined;
    if (!active) {
      this.group.visible = false;
      publishMapSelection({ deepGates: {}, deepGateOccupants: {}, deepDay: null });
      return;
    }
    const { spacing } = active.calendar;
    const heart = normalized(deepCenter(spacing));
    const center = getWorldPositionForHex(heart);
    placeDeepFloor(center, active.rules, active.size);
    const untilNextDay = (active.today.end - now) * 1000;
    if (untilNextDay > 0) this.dayTimer = setTimeout(() => this.place(), Math.min(2_147_483_647, untilNextDay));
    const day = deepDayAt(this.store, gameId, now);
    this.group.visible = day !== undefined && isWithinWorldOriginReach(heart);
    const gates = day ? deepGateTiles(active.rules, day, spacing) : [];
    publishMapSelection({
      deepGates: Object.fromEntries(gates.map(({ aspect, col, row }) => [aspect, { col, row }])),
      deepDay: day ? { day: Number(day.day), size: day.size } : null,
      deepSpacing: spacing,
      deepGateOccupants: Object.fromEntries(
        gates.flatMap(({ aspect, col, row }) => {
          const occupant = this.store.get("TileOccupancy", { game_id: gameId, col, row, alt: false });
          return occupant ? [[aspect, Number(occupant.entity_id)]] : [];
        }),
      ),
    });
    if (!this.group.visible) return;
    void this.prepareGates();
    const own = viewerAspects(this.store, gameId, accountAddress() ?? null);
    this.ownAspects = own;
    for (const gate of gates) {
      const behindTheArmy = getWorldPositionForHex(normalized(gate));
      behindTheArmy.z -= GATE_SET_BACK;
      this.gates[gate.aspect].position.copy(placePositionOnTerrain(behindTheArmy, this.terrain));
      paintDeepGateSide(this.gates[gate.aspect], own.has(gate.aspect) ? SIDE_HEX.own : null);
    }
  }
}

const normalized = ({ col, row }: { col: number; row: number }) => ({
  col: col - FELT_CENTER(),
  row: row - FELT_CENTER(),
});

const GATE_SET_BACK = 0.6;

function gateSlot(aspect: AspectId): Group {
  const slot = new Group();
  slot.name = `deep-gateway-${aspect}`;
  return slot;
}

function disposeObjectTree(root: Object3D): void {
  const disposed = new Set<Material>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material || disposed.has(material)) continue;
      disposed.add(material);
      if ("map" in material && material.map && typeof material.map.dispose === "function") {
        material.map.dispose();
      }
      material.dispose();
    }
  });
}
