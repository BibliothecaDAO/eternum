import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

import { coldLinksScript } from "./cold-links.mjs";

const VERTEX = "#version 300 es\nin vec3 position;\nvoid main() {\n\tgl_Position = vec4( position, 1.0 );\n}\n";
const FRAGMENT = "#version 300 es\nout vec4 fragColor;\nvoid main()\n{\n\tfragColor = vec4( 1.0 );\n}\n";

const pageWithWebGL = () => {
  const sent = [];
  class WebGL2RenderingContext {
    SHADER_TYPE = 0x8b4f;
    VERTEX_SHADER = 0x8b31;
    FRAGMENT_SHADER = 0x8b30;
    getShaderParameter(shader) {
      return shader.type;
    }
    shaderSource(shader, source) {
      sent.push(source);
    }
  }
  return { page: { WebGL2RenderingContext }, sent };
};

const compileInPage = (salt) => {
  const { page, sent } = pageWithWebGL();
  runInNewContext(coldLinksScript(salt), page);
  const gl = new page.WebGL2RenderingContext();
  gl.shaderSource({ type: gl.VERTEX_SHADER }, VERTEX);
  gl.shaderSource({ type: gl.FRAGMENT_SHADER }, FRAGMENT);
  return sent;
};

describe("cold links", () => {
  it("opens each shader's main with a branch no vertex or pixel takes, keyed by the run's salt", () => {
    expect(compileInPage(4321)).toEqual([
      "#version 300 es\nin vec3 position;\nvoid main() {\n\tif ( gl_VertexID == -4321 ) return;\n\tgl_Position = vec4( position, 1.0 );\n}\n",
      "#version 300 es\nout vec4 fragColor;\nvoid main()\n{\n\tif ( gl_FragCoord.x < -4321.0 ) return;\n\tfragColor = vec4( 1.0 );\n}\n",
    ]);
  });

  it("sends the same text for the same salt, so a run's second entry can still be answered by the cache", () => {
    expect(compileInPage(7)).toEqual(compileInPage(7));
    expect(compileInPage(7)).not.toEqual(compileInPage(8));
  });
});
