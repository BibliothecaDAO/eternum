#version 300 es
precision highp float;
out vec4 color;
uniform highp sampler2D noises;
uniform vec2 size;
uniform float seconds, burst, glow, cloudSize, span;
float noise(vec2 p) {
  return texture(noises, (p + 1.) / span).r;
}
float cloud(vec2 p, out vec2 folds) {
  vec2 q = vec2(noise(p + vec2(0, seconds * .11)), noise(p + vec2(5.2, 1.3) - seconds * .09));
  folds = vec2(noise(p + 1.35 * q + vec2(1.7, 9.2) + seconds * .13), noise(p + 1.35 * q + vec2(8.3, 2.8) - seconds * .1));
  return noise(p + 1.5 * folds);
}
void main() {
  vec2 at = (gl_FragCoord.xy - size * .5) / min(size.x, size.y);
  at.y += .02;
  float away = length(at), pulled = burst * burst * (3. - 2. * burst);
  float turn = pulled * 2.6 * exp(-away * 1.1);
  vec2 swirled = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * at / (1. + pulled * 2.6);
  vec2 p = swirled * cloudSize + vec2(3.1, 2.), folds, behind;
  float thick = cloud(p, folds), thickBehind = cloud(p + normalize(vec2(-.5, .9)) * .15, behind);
  float lit = clamp((thick - thickBehind) * 4.6 + .46, 0., 1.), body = smoothstep(.24, .7, thick);
  vec3 shade = mix(vec3(.092, .046, .205), vec3(.19, .095, .40), body);
  shade = mix(shade, vec3(.40, .24, .74), pow(lit, 2.2) * body * .85);
  shade = mix(shade, vec3(.60, .27, .72), smoothstep(.52, .8, folds.x) * .22 * body);
  shade *= mix(1., .72, smoothstep(.35, .62, folds.y));
  shade += vec3(.42, .22, .95) * exp(-away * away * 5.5) * (.05 + .34 * glow) * (.45 + .9 * thick);
  shade *= 1. - .3 * smoothstep(.45, 1.25, away);
  if (burst <= 0.) {
    color = vec4(shade, 1);
    return;
  }
  float ragged = (thick - .5) * 1.15 + (noise(swirled * 9. + seconds) - .5) * .35;
  float edge = away + ragged * .75 * (1. - .3 * pulled);
  float front = mix(-.42, 2.6, burst * burst * .45 + burst * .55);
  float rim = (1. - smoothstep(0., .34, abs(edge - front - .2))) * (1. - burst * .6);
  shade += vec3(.62, .38, 1.) * rim * .85 + vec3(1., .82, .5) * pow(rim, 5.) * .35;
  float cover = smoothstep(0., .34, edge - front) * (1. - smoothstep(.8, 1., burst));
  color = vec4(shade * cover, cover);
}
