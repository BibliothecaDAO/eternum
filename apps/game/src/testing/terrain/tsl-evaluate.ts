import { type DataTexture, RepeatWrapping } from "three";
import type Node from "three/src/nodes/core/Node.js";

type Parts = Record<string, unknown> & {
  aNode?: Parts;
  bNode?: Parts;
  cNode?: Parts;
  node?: Parts;
  nodes?: Parts[];
  value?: unknown;
};

const COMPONENTS = "xyzw";
const COLOURS = "rgba";

const OPERATORS: Record<string, (a: number, b: number) => number> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
  "%": (a, b) => a - b * Math.floor(a / b),
  ">": (a, b) => Number(a > b),
  ">=": (a, b) => Number(a >= b),
  "<": (a, b) => Number(a < b),
  "<=": (a, b) => Number(a <= b),
  "&&": (a, b) => Number(a !== 0 && b !== 0),
  "==": (a, b) => Number(a === b),
  "&": (a, b) => (a & b) >>> 0,
  "|": (a, b) => (a | b) >>> 0,
  "^": (a, b) => (a ^ b) >>> 0,
  "<<": (a, b) => (a << b) >>> 0,
  ">>": (a, b) => a >>> b,
};

const CONVERSIONS: Record<string, (value: number) => number> = {
  int: Math.trunc,
  uint: (value) => Math.trunc(value) >>> 0,
};

const METHODS: Record<string, (...values: number[]) => number> = {
  floor: Math.floor,
  round: Math.round,
  abs: Math.abs,
  sign: Math.sign,
  oneMinus: (a) => 1 - a,
  negate: (a) => -a,
  sqrt: Math.sqrt,
  sin: Math.sin,
  max: Math.max,
  min: Math.min,
  step: (edge, x) => Number(x >= edge),
  clamp: (x, low, high) => Math.min(high, Math.max(low, x)),
  mix: (a, b, share) => a + (b - a) * share,
  smoothstep: (low, high, x) => {
    const share = Math.min(1, Math.max(0, (x - low) / (high - low)));
    return share * share * (3 - 2 * share);
  },
};

const zip = (parts: number[][], combine: (...values: number[]) => number): number[] =>
  Array.from({ length: Math.max(...parts.map((part) => part.length)) }, (_, index) =>
    combine(...parts.map((part) => part[part.length === 1 ? 0 : index]!)),
  );

const numbersOf = (value: unknown): number[] => {
  if (typeof value === "number") return [value];
  if (typeof value === "boolean") return [Number(value)];
  return (value as { toArray(): number[] }).toArray();
};

function loadTexel(texture: DataTexture, [column, row]: number[]): number[] {
  const { data, width } = texture.image as { data: Uint8Array; width: number };
  const at = (row! * width + column!) * 4;
  return Array.from(data.subarray(at, at + 4), (value) => value / 255);
}

const texelAt = (index: number, across: number, wrapping: number): number =>
  wrapping === RepeatWrapping ? ((index % across) + across) % across : Math.min(across - 1, Math.max(0, index));

function sampleTexture(texture: DataTexture, [u, v]: number[]): number[] {
  const { data, width, height } = texture.image as { data: ArrayLike<number>; width: number; height: number };
  const channels = data.length / (width * height);
  const scale = data instanceof Float32Array ? 1 : 1 / 255;
  const texel = (column: number, row: number, channel: number) => {
    const col = texelAt(column, width, texture.wrapS);
    const line = texelAt(row, height, texture.wrapT);
    return data[(line * width + col) * channels + channel]! * scale;
  };
  const x = u! * width - 0.5;
  const y = (texture.flipY ? 1 - v! : v!) * height - 0.5;
  const nearest = data instanceof Float32Array;
  const [left, top] = nearest ? [Math.round(x), Math.round(y)] : [Math.floor(x), Math.floor(y)];
  const [acrossShare, downShare] = nearest ? [0, 0] : [x - left, y - top];
  return Array.from({ length: channels }, (_, channel) => {
    const upper = texel(left, top, channel) * (1 - acrossShare) + texel(left + 1, top, channel) * acrossShare;
    const lower = texel(left, top + 1, channel) * (1 - acrossShare) + texel(left + 1, top + 1, channel) * acrossShare;
    return upper * (1 - downShare) + lower * downShare;
  });
}

function work(node: Parts, evaluate: (part: Parts) => number[]): number[] {
  const type = (node as { type?: string }).type;
  if (type === "VarNode" || type === "SubBuild") return evaluate(node.node!);
  if (type === "ConvertNode") {
    const convert = CONVERSIONS[node.convertTo as string];
    return convert ? evaluate(node.node!).map(convert) : evaluate(node.node!);
  }
  if (type === "ConstNode" || type === "UniformNode") return numbersOf(node.value);
  if (type === "JoinNode") return node.nodes!.flatMap((part) => evaluate(part));
  if (type === "SplitNode") {
    const whole = evaluate(node.node!);
    return [...(node.components as string)].map(
      (letter) => whole[Math.max(COMPONENTS.indexOf(letter), COLOURS.indexOf(letter))]!,
    );
  }
  if (type === "OperatorNode")
    return zip([evaluate(node.aNode!), evaluate(node.bNode!)], OPERATORS[node.op as string]!);
  if (type === "ConditionalNode")
    return evaluate(evaluate(node.condNode as Parts)[0] ? (node.ifNode as Parts) : (node.elseNode as Parts));
  if (type === "TextureNode") {
    const read = node.sampler === false ? loadTexel : sampleTexture;
    return read(node.value as DataTexture, evaluate(node.uvNode as Parts));
  }
  if (type === "MathNode") {
    const method = node.method as string;
    const inputs = [node.aNode, node.bNode, node.cNode]
      .filter((input): input is Parts => Boolean(input))
      .map((input) => evaluate(input));
    if (method === "dot") return [inputs[0]!.reduce((sum, value, index) => sum + value * inputs[1]![index]!, 0)];
    if (method === "all") return [Number(inputs[0]!.every((value) => value !== 0))];
    return zip(inputs, METHODS[method]!);
  }
  const called = node.shaderNode as { jsFunc(inputs: unknown): Parts } | undefined;
  if (called) return evaluate(called.jsFunc(node.rawInputs));
  throw new Error(`No evaluation of ${String(type)} ${String(node.method ?? node.op ?? "")}`);
}

export function evaluateTsl(root: Node): number[] {
  const known = new Map<Parts, number[]>();
  const evaluate = (node: Parts): number[] => {
    const value = known.get(node) ?? work(node, evaluate);
    known.set(node, value);
    return value;
  };
  return evaluate(root as unknown as Parts);
}
