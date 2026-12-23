import { worldOrigin } from "../world-origin";
import type { TerrainFogMask } from "./terrain-fog-mask";
import type { TerrainPageWorkerMessage, TerrainPageWorkerResponse } from "./terrain-page-worker";
import type {
  PreparedTerrainPage,
  TerrainPageRequest,
  TerrainPropInstance,
  TerrainShroudInstance,
} from "./terrain-types";

interface PendingTerrainPage {
  props: TerrainPropInstance[];
  reject(error: Error): void;
  resolve(page: PreparedTerrainPage): void;
}

interface PendingTerrainFogMask {
  reject(error: Error): void;
  resolve(mask: TerrainFogMask | null): void;
}

export class TerrainPageWorkerClient {
  private readonly pending = new Map<number, PendingTerrainPage>();
  private readonly pendingFogMasks = new Map<number, PendingTerrainFogMask>();
  private readonly worker: Worker;
  private nextId = 1;
  private disposed = false;

  constructor() {
    this.worker = new Worker(new URL("./terrain-page-worker.ts", import.meta.url), {
      name: "procedural-terrain-page-builder",
      type: "module",
    });
    this.worker.addEventListener("message", this.handleMessage);
    this.worker.addEventListener("error", this.handleWorkerError);
  }

  prepare(request: TerrainPageRequest): Promise<PreparedTerrainPage> {
    return this.askForPage(request, false);
  }

  prepareKept(request: TerrainPageRequest): Promise<PreparedTerrainPage> {
    return this.askForPage(request, true);
  }

  private askForPage(request: TerrainPageRequest, isKept: boolean): Promise<PreparedTerrainPage> {
    if (this.disposed) return Promise.reject(new Error("Terrain page worker has been disposed"));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { props: [], reject, resolve });
      // The worker's module has its own origin; a page is built around the caller's.
      this.tell({ id, isKept, kind: "terrain-page", origin: worldOrigin(), request });
    });
  }

  prepareFogMask(instances: readonly TerrainShroudInstance[]): Promise<TerrainFogMask | null> {
    if (this.disposed) return Promise.reject(new Error("Terrain page worker has been disposed"));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pendingFogMasks.set(id, { reject, resolve });
      this.tell({ id, instances: [...instances], kind: "fog-mask" });
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.stopListening();
    this.worker.terminate();
  }

  leaveOnceKept(): void {
    if (this.disposed) return;
    this.stopListening();
    this.tell({ kind: "leave" });
  }

  private tell(message: TerrainPageWorkerMessage): void {
    this.worker.postMessage(message);
  }

  private stopListening(): void {
    this.disposed = true;
    this.worker.removeEventListener("message", this.handleMessage);
    this.worker.removeEventListener("error", this.handleWorkerError);
    this.rejectAll(new Error("Terrain page worker was disposed before completing pending work"));
  }

  private readonly handleMessage = (event: MessageEvent<TerrainPageWorkerResponse>) => {
    if (event.data.kind === "fog-mask") {
      this.resolveFogMaskResponse(event.data);
      return;
    }
    const pending = this.pending.get(event.data.id);
    if (!pending) return;
    if (event.data.kind === "terrain-props") {
      pending.props.push(...(event.data.props ?? []));
      return;
    }
    this.pending.delete(event.data.id);
    if (event.data.error) {
      pending.reject(new Error(event.data.error));
      return;
    }
    if (!event.data.page) {
      pending.reject(new Error("Terrain page worker returned no page"));
      return;
    }
    pending.resolve({ ...event.data.page, propInstances: pending.props });
  };

  private resolveFogMaskResponse(response: TerrainPageWorkerResponse): void {
    const pending = this.pendingFogMasks.get(response.id);
    if (!pending) return;
    this.pendingFogMasks.delete(response.id);
    if (response.error) {
      pending.reject(new Error(response.error));
      return;
    }
    pending.resolve(response.fogMask ?? null);
  }

  private readonly handleWorkerError = (event: ErrorEvent) => {
    this.rejectAll(new Error(event.message || "Terrain page worker failed"));
  };

  private rejectAll(error: Error): void {
    this.pending.forEach(({ reject }) => reject(error));
    this.pending.clear();
    this.pendingFogMasks.forEach(({ reject }) => reject(error));
    this.pendingFogMasks.clear();
  }
}
