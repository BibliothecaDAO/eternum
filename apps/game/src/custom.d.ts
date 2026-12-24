declare module "*.svg" {
  import type { FunctionComponent, SVGProps } from "react";

  export const ReactComponent: FunctionComponent<SVGProps<SVGSVGElement> & { title?: string }>;

  export default ReactComponent;
}

declare module "three/src/renderers/common/nodes/NodeManager.js" {
  export default class NodeManager {
    constructor(renderer: unknown, backend: unknown);
    maxIdleNodeBuilderStates: number;
    getForRender(renderObject: object): unknown;
    delete(object: object): unknown;
  }
}

declare module "three/src/renderers/common/Bindings.js" {
  export default class Bindings {
    constructor(
      backend: unknown,
      nodes: unknown,
      textures: object,
      attributes: unknown,
      pipelines: object,
      info: unknown,
    );
    getSharedBindGroup<Group extends object>(bindGroup: Group, renderContext?: object): Group;
  }
}

declare module "three/src/renderers/common/Pipelines.js" {
  export default class Pipelines {
    constructor(backend: object, nodes: object, info: object);
    isReady(renderObject: object): boolean;
    getForRender(renderObject: object): object;
    delete(renderObject: object): void;
  }
}

declare module "three/src/renderers/webgl-fallback/WebGLBackend.js" {
  export default class WebGLBackend {
    createRenderPipeline(renderObject: object, promises: Promise<void>[] | null): void;
  }
}

declare module "three/src/renderers/webgpu/utils/WebGPUAttributeUtils.js" {
  export default class WebGPUAttributeUtils {
    constructor(backend: object);
    getVertexBufferLayoutCacheKey(renderObject: object): string;
  }
}

declare module "three/src/renderers/common/RenderObject.js" {
  /** What the WebGPU renderer keeps per drawn object and pass; it lives until the object or a material is disposed. */
  export default class RenderObject {
    constructor(
      nodes: unknown,
      geometries: unknown,
      renderer: unknown,
      object: unknown,
      material: unknown,
      scene: unknown,
      camera: unknown,
      lightsNode: unknown,
      renderContext: unknown,
      clippingContext: unknown,
    );
    getGeometryCacheKey(): string;
    onDispose: () => void;
    readonly onMaterialDispose: () => void;
  }
}
