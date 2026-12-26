#version 300 es
precision highp float;
in vec3 normal, at;
in float order;
out vec4 color;
uniform float share, shown;
const vec3 GOLD = vec3(.953, .816, .541), BRONZE = vec3(.40, .20, .07), PALE = vec3(1., .965, .84);
const float SHINE = .45;
float strip(float away, float wide) {
  return exp(-pow(away / wide, 2.));
}
void main() {
  vec3 facing = normalize(normal), seen = normalize(vec3(-at.xy, 3.2 - at.z)), sun = normalize(vec3(-.45, .7, .85));
  vec3 mirrored = reflect(-seen, facing);
  float across = mirrored.x * .85 + mirrored.y * .5 - SHINE;
  float flash = (strip(across, .13) + .55 * strip(across + .42, .06)) * smoothstep(-.1, .4, facing.z);
  float side = 1. - clamp(facing.z, 0., 1.);
  float light = .62 + .46 * (dot(facing, sun) - sun.z) + .36 * flash - .17 * side;
  vec3 gold = light < .62 ? mix(BRONZE, GOLD, clamp(light / .62, 0., 1.)) : mix(GOLD, PALE, clamp((light - .62) / .38, 0., 1.));
  gold += vec3(.30, .13, .62) * side * side * smoothstep(.1, -.7, facing.y) * .55;
  gold *= mix(.34, 1., smoothstep(order - .004, order + .012, share));
  gold += vec3(1., .74, .36) * strip(order - share, .022) * step(share, .999) * .9;
  color = vec4(gold * shown, shown);
}
