import { AmbientLight, HemisphereLight } from "three";
import { mix, normalWorld } from "three/tsl";
import {
  AmbientLightNode,
  HemisphereLightNode,
  WebGPURenderer as ThreeRenderer,
  type Node,
  type NodeBuilder,
} from "three/webgpu";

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

export class WebGPURenderer extends ThreeRenderer {
  constructor(parameters?: ConstructorParameters<typeof ThreeRenderer>[0]) {
    super(parameters);
    lightTheSkyWithoutShine();
  }
}
