#version 300 es
precision highp float;
out vec4 color;
uniform sampler2D noises;
uniform vec2 size;
uniform float seconds, glow, burst, span;

float noiseAt(vec2 p) {
  return texture(noises, (p + 1.) / span).r;
}

float mist(vec2 p) {
  vec2 a = vec2(noiseAt(p + vec2(.02, .07) * seconds), noiseAt(p + vec2(4.5, 1.3) - .045 * seconds));
  vec2 b = vec2(noiseAt(p + 1.6 * a + vec2(1.7, 9.2) + seconds * .048),
                noiseAt(p + 1.35 * a + vec2(8.3, 2.8) - seconds * .037));
  return noiseAt(p + 1.6 * b) * .82 + noiseAt(p * 2.7 + a + b * .6) * .18;
}

vec3 motes(vec2 at) {
  vec2 grid = at * 11. - vec2(0., seconds * .1);
  vec2 cell = floor(grid);
  vec3 seed = fract(sin(dot(cell, vec2(31.7, 85.3))) * vec3(539.5, 1472.2, 3533.));
  float d = length(fract(grid) - (.1 + .8 * seed.xy));
  float light = 1. - smoothstep(.003, .012 + .02 * seed.z, d);
  vec3 tint = mix(vec3(.89, .79, 1.), vec3(1., .8, .47), step(.65, seed.z));
  return tint * light * (.3 + .24 * sin(seconds + seed.z * 12.));
}

float band(float distanceFromCenter) {
  return exp(-distanceFromCenter * distanceFromCenter);
}

void main() {
  vec2 uv = gl_FragCoord.xy / size;
  float shortest = min(size.x, size.y);
  vec2 at = (uv - .5) * size / shortest;
  float radius = length(at);
  float angle = (.48 + burst * .95) * exp(-radius * 1.35);
  vec2 p = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * at;
  p *= vec2(1.7, 2.45) / (1. + burst * .85);
  p += vec2(3.12, 2.32);

  float fog = mist(p);
  vec2 radial = normalize(at + vec2(.001));
  float light = mist(p - radial * .06 + vec2(-.025, .018));
  float edge = clamp(.24 + (fog - light) * 3.9, 0., 1.);
  float cloud = smoothstep(.22, .74, fog);
  float dense = noiseAt(p * .82 + (seconds - 9.) * .02);
  float hot = edge * edge * cloud;
  vec3 ink = vec3(.045, .018, .116);
  vec3 vapor = mix(vec3(.16, .06, .32), vec3(.33, .13, .54), dense);
  vec3 shade = mix(ink, vapor, cloud);
  shade += hot * mix(vec3(.29, .19, .56), vec3(.48, .16, .34), smoothstep(.42, .85, dense));
  float halo = band((radius - .32) / .19);
  float pulse = .07 * sin(seconds * 2.4);
  shade += vec3(.14, .08, .28) * halo * (.48 + glow * .65 + pulse) * (.3 + fog);
  shade *= .52 + .48 * smoothstep(.04, .31, radius);
  shade *= 1. - .75 * smoothstep(.32, .83, length(uv - .5));

  float jagged = (fog - .5) * .49 + (noiseAt(p * 3. + seconds * .04) - .5) * .13;
  float front = mix(burst, smoothstep(0., 1., burst), .5) * length(size) / shortest * .7 - .16;
  float outside = radius + jagged - front;
  float rim = band((outside - .06) / .102) * smoothstep(0., .26, burst) * (1. - burst);
  shade += vec3(.68, .4, 1.) * rim * (.5 + hot) + vec3(.9, .6, .21) * pow(rim, 4.);
  float cover = mix(1., smoothstep(-.075, .18, outside), smoothstep(0., .22, burst)) * (1. - smoothstep(.78, 1., burst));
  shade += motes(at) * smoothstep(.21, .26, radius);
  color = vec4(shade * cover, cover);
}
