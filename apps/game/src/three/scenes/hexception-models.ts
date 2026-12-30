import { Box3, Group, type AnimationClip } from "three";
import { disposeSceneTemplates } from "../utils/scene-templates";

interface BuildingModel {
  model: Group;
  animations: AnimationClip[];
}

/** A building grows and turns about its standing base, independent of the source file's origin. */
export function prepareBuildingModel(source: Group): Group {
  const model = new Group();
  source.position.set(0, 0, 0);
  source.rotation.y = 0;
  const base = new Box3().setFromObject(source, true).min.y;
  if (!Number.isFinite(base)) throw new Error("Cannot place a building without finite geometry");
  source.position.y = -base;
  model.add(source);
  model.rotation.y = BUILDING_TEMPLATE_YAW;
  return model;
}

export const BUILDING_TEMPLATE_YAW = Math.PI;
const FACING_STEP = Math.PI / 3;

export function buildingTurnY(facing: number): number {
  return facing === 0 ? 0 : -facing * FACING_STEP;
}

/**
 * The realm view's building models by path, each loaded the first time a building draws it. Scene-owned sources survive
 * view switches; only pending requests suppress another load.
 */
export class HexceptionModels {
  private readonly models = new Map<string, BuildingModel>();
  private readonly pending = new Map<string, Promise<void>>();
  private disposed = false;

  constructor(
    private readonly load: (path: string) => Promise<BuildingModel>,
    private readonly reconcile: () => void,
  ) {}

  get(path: string): BuildingModel | undefined {
    return this.models.get(path);
  }

  request(path: string): Promise<void> {
    if (this.disposed || this.models.has(path)) return Promise.resolve();
    const pending = this.pending.get(path);
    if (pending) return pending;
    const request = this.load(path)
      .then((model) => {
        if (this.disposed) {
          disposeSceneTemplates([model.model]);
          return;
        }
        this.models.set(path, model);
        this.reconcile();
      })
      .finally(() => this.pending.delete(path));
    this.pending.set(path, request);
    return request;
  }

  dispose(): void {
    this.disposed = true;
    disposeSceneTemplates([...this.models.values()].map(({ model }) => model));
    this.models.clear();
  }
}
