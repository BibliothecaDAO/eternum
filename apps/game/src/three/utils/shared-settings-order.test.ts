import Bindings from "three/src/renderers/common/Bindings.js";
import { uniform } from "three/tsl";
import { expect, it } from "vitest";

type Setting = ReturnType<typeof uniform>;

const orderOf = (settings: readonly Setting[]): Setting[] => {
  const bindings = new Bindings({ renderer: {} }, null, {}, null, {}, null);
  const group = { isNodeUniformsGroup: true, uniforms: settings.map((node) => ({ nodeUniform: { node } })) };
  bindings.getSharedBindGroup({ bindings: [group] });
  return group.uniforms.map(({ nodeUniform }) => nodeUniform.node);
};

it("lists a place's settings in one order, whether its lights were made before the camera's or after", () => {
  const firstLights = [uniform(1), uniform(2)] as const;
  const camera = uniform(0).setName("cameraPosition") as Setting;
  const laterLights = [uniform(1), uniform(2)] as const;

  expect(orderOf([firstLights[1], camera, firstLights[0]])).toEqual([camera, ...firstLights]);
  expect(orderOf([laterLights[1], laterLights[0], camera])).toEqual([camera, ...laterLights]);
});
