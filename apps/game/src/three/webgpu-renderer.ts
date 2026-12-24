import { AmbientLight, HemisphereLight } from "three";
import { mix, normalWorld } from "three/tsl";
import {
  AmbientLightNode,
  HemisphereLightNode,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  PhongLightingModel,
  WebGPURenderer as ThreeRenderer,
  type LightingModel,
  type Node,
  type NodeBuilder,
} from "three/webgpu";
import { diffuseColor, materialMetalness } from "three/tsl";

import { settledGraphics } from "./render-profile";

type LitBuilder = NodeBuilder & { context: { irradiance: Node<"vec3"> } };

class DiffuseAmbientLightNode extends AmbientLightNode {
  declare colorNode: Node<"vec3">;

  override setup(builder: LitBuilder): undefined {
    builder.context.irradiance.addAssign(this.colorNode);
  }
}

class DiffuseHemisphereLightNode extends HemisphereLightNode {
  declare colorNode: Node<"vec3">;
  declare groundColorNode: Node<"vec3">;
  declare lightDirectionNode: Node<"vec3">;

  override setup(builder: LitBuilder): undefined {
    const skyShare = normalWorld.dot(this.lightDirectionNode).mul(0.5).add(0.5);
    builder.context.irradiance.addAssign(mix(this.groundColorNode, this.colorNode, skyShare));
  }
}

function lightTheSkyWithoutShine(): void {
  AmbientLight.registerNode(DiffuseAmbientLightNode);
  HemisphereLight.registerNode(DiffuseHemisphereLightNode);
}

interface LitMaterial {
  metalnessNode: Node<"float"> | null;
  setupLightingModel(): LightingModel;
  setupVariants(builder: NodeBuilder): void;
}

const METAL_DARKENS = 0.8;
const standardMaterial = MeshStandardNodeMaterial.prototype as unknown as LitMaterial;
const withShine = {
  setupLightingModel: standardMaterial.setupLightingModel,
  setupVariants: standardMaterial.setupVariants,
};
const isMatte = (material: LitMaterial) =>
  settledGraphics()?.profile.shine === false && !(material instanceof MeshPhysicalNodeMaterial);

standardMaterial.setupLightingModel = function () {
  return isMatte(this) ? new PhongLightingModel(false) : withShine.setupLightingModel.call(this);
};
standardMaterial.setupVariants = function (builder) {
  if (!isMatte(this)) return withShine.setupVariants.call(this, builder);
  const metal = this.metalnessNode ?? materialMetalness;
  diffuseColor.rgb.assign(diffuseColor.rgb.mul(metal.mul(METAL_DARKENS).oneMinus()));
};

type FramedRenderer = { _nodes: { nodeFrame: { renderId: number } } };

export class WebGPURenderer extends ThreeRenderer {
  private preparations = 0;

  constructor(parameters?: ConstructorParameters<typeof ThreeRenderer>[0]) {
    super(parameters);
    lightTheSkyWithoutShine();
  }

  override async compileAsync(...asked: Parameters<ThreeRenderer["compileAsync"]>): Promise<void> {
    if (!this.initialized) await this.init();
    this.preparations += 1;
    (this as unknown as FramedRenderer)._nodes.nodeFrame.renderId = -2 * this.preparations;
    await super.compileAsync(...asked);
  }
}
