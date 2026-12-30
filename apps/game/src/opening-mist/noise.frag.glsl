#version 300 es
precision highp float;
out vec4 color;
uniform float pixels, span;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
const mat2 TURN = mat2(.8, .6, -.6, .8);
void main() {
  vec2 p = gl_FragCoord.xy * span / pixels - 1.;
  float share = .5, sum = 0.;
  for (int i = 0; i < 5; i++) {
    sum += share * noise(p);
    p = TURN * p * 2.03 + 7.1;
    share *= .46;
  }
  color = vec4(sum, 0, 0, 1);
}
