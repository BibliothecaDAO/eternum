#version 300 es
layout(location = 0) in vec3 place;
layout(location = 1) in vec3 facing;
layout(location = 2) in vec3 own;
uniform vec2 turn;
uniform float rise, share, apart, box;
out vec3 normal, at;
out float order;
const float AWAY = 3.2;
void main() {
  vec3 stands = place + vec3(0, 0, own.y * rise * smoothstep(own.x - .02, own.x + .1, share));
  stands += vec3(place.xy * .35, .5) * apart;
  stands.y += own.z * .62 * apart;
  vec2 tilt = turn - vec2(0, own.z * .55 * apart);
  vec2 c = cos(tilt), s = sin(tilt);
  mat3 nods = mat3(1, 0, 0, 0, c.y, s.y, 0, -s.y, c.y);
  mat3 turns = mat3(c.x, 0, -s.x, 0, 1, 0, s.x, 0, c.x);
  at = nods * turns * stands;
  normal = nods * turns * facing;
  order = own.x;
  gl_Position = vec4(at.xy * 2. / box * AWAY, -at.z * .4 * (AWAY - at.z), AWAY - at.z);
}
