export function coldLinksScript(salt) {
  return `(${installColdLinks})(globalThis, ${JSON.stringify(salt)});`;
}

function installColdLinks(page, salt) {
  const context = page.WebGL2RenderingContext?.prototype;
  if (!context) return;
  const shaderSource = context.shaderSource;
  context.shaderSource = function (shader, source) {
    const never =
      this.getShaderParameter(shader, this.SHADER_TYPE) === this.VERTEX_SHADER
        ? `gl_VertexID == ${-salt}`
        : `gl_FragCoord.x < ${-salt}.0`;
    return shaderSource.call(
      this,
      shader,
      source.replace(/void\s+main\s*\(\s*\)\s*\{/, (opening) => `${opening}\n\tif ( ${never} ) return;`),
    );
  };
}
