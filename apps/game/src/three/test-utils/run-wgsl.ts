type Value = readonly number[];
type Call = (...args: Value[]) => Value;

const SWIZZLE = "xyzw";
const each = (by: (a: number, b: number) => number, a: Value, b: Value): Value =>
  (a.length > b.length ? a : b).map((_, at) => by(a[at] ?? a[0]!, b[at] ?? b[0]!));
const vectorOf =
  (length: number): Call =>
  (...parts) => {
    const all = parts.flat();
    return all.length === 1 ? Array<number>(length).fill(all[0]!) : all;
  };

const OPERATORS: Record<string, (a: number, b: number) => number> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
};

const BUILT_IN: Record<string, Call> = {
  vec2: vectorOf(2),
  vec3: vectorOf(3),
  vec4: vectorOf(4),
  floor: (value) => value.map(Math.floor),
  fract: (value) => value.map((part) => part - Math.floor(part)),
  step: (edge, value) => each((from, at) => (at >= from ? 1 : 0), edge, value),
  mix: ([from], [to], [by]) => [from! * (1 - by!) + to! * by!],
};

function solve(expression: string, known: Record<string, Value>, calls: Record<string, Call>): Value {
  const left = expression.replaceAll("<f32>", "").match(/[\w.]+|\S/g) ?? [];
  const valueOf = (name: string): Value => {
    if (/^\d/.test(name)) return [Number(name)];
    if (known[name]) return known[name];
    const [base, parts] = name.split(".") as [string, string?];
    const value = known[base];
    if (!value || !parts) throw new Error(`the shader reads ${name}, which was not given`);
    return partsOf(value, parts);
  };
  const partsOf = (value: Value, parts: string): Value => [...parts].map((part) => value[SWIZZLE.indexOf(part)]!);
  const listed = (): Value[] => {
    const values: Value[] = [];
    do {
      left.shift();
      values.push(sum());
    } while (left[0] === ",");
    left.shift();
    return values;
  };
  const term = (): Value => {
    if (left[0] === "(") return swizzled(listed()[0]!);
    const name = left.shift()!;
    if (left[0] !== "(") return valueOf(name);
    const call = calls[name];
    if (!call) throw new Error(`the shader calls ${name}, which was not given`);
    return swizzled(call(...listed()));
  };
  const swizzled = (value: Value): Value => (left[0]?.startsWith(".") ? partsOf(value, left.shift()!.slice(1)) : value);
  const sum = (): Value => {
    let value = term();
    while (OPERATORS[left[0]!]) value = each(OPERATORS[left.shift()!]!, value, term());
    return value;
  };
  return sum();
}

export function colourDrawnBy(wgsl: string, given: Record<string, Value>, calls: Record<string, Call>): Value {
  const known = { ...given };
  const flow = wgsl.slice(wgsl.indexOf("@fragment"));
  for (const [, name, expression] of flow.matchAll(/^\s*(?:let )?(\w+) = (.+);$/gm)) {
    known[name!] = solve(expression!, known, { ...BUILT_IN, ...calls });
    if (name === "DiffuseColor") return known[name]!;
  }
  throw new Error("the shader draws no colour");
}
