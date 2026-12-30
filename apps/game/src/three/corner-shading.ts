import { vec2, vec3, vec4, vertexStage } from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";
import { settledGraphics } from "./render-profile";

export const shadesAtCorners = (): boolean => settledGraphics()?.profile.shadesAtCorners === true;

export const atCorners = <Kind extends "float" | "vec2" | "vec3">(node: Node<Kind>): Node<Kind> =>
  shadesAtCorners() ? (vertexStage(node) as unknown as Node<Kind>) : node;

const PARTS = { float: 1, vec2: 2, vec3: 3, vec4: 4 } as const;
type Kind = keyof typeof PARTS;

interface CornerValue<Of extends Kind> {
  kind: Of;
  node: Node<Of>;
}

type CornerValues = Record<string, { [Of in Kind]: CornerValue<Of> }[Kind]>;
type Handed<Values extends CornerValues> = { [Name in keyof Values]: Node<Values[Name]["kind"]> };

type Part = Node<"float">;

const partsOf = ({ kind, node }: CornerValues[string]): Part[] =>
  kind === "float"
    ? [node as Part]
    : (["x", "y", "z", "w"] as const).slice(0, PARTS[kind]).map((axis) => (node as Node<"vec4">)[axis]);

const JOINED = {
  float: ([x]: Part[]) => x!,
  vec2: ([x, y]: Part[]) => vec2(x!, y!),
  vec3: ([x, y, z]: Part[]) => vec3(x!, y!, z!),
  vec4: ([x, y, z, w]: Part[]) => vec4(x!, y!, z!, w!),
} satisfies Record<Kind, (parts: Part[]) => Node>;

function fourByFour(parts: Part[]): Node<"vec4">[] {
  return Array.from({ length: Math.ceil(parts.length / 4) }, (_, at) => {
    const [x, y, z, w] = parts.slice(at * 4, at * 4 + 4);
    return vec4(x!, y ?? 0, z ?? 0, w ?? 0) as unknown as Node<"vec4">;
  });
}

export function handedFromCorners<Values extends CornerValues>(values: Values): Handed<Values> {
  const named = Object.entries(values);
  const crossed = fourByFour(named.flatMap(([, value]) => partsOf(value))).flatMap((four) =>
    partsOf({ kind: "vec4", node: vertexStage(four) as unknown as Node<"vec4"> }),
  );
  let from = 0;
  return Object.fromEntries(
    named.map(([name, { kind }]) => [name, JOINED[kind](crossed.slice(from, (from += PARTS[kind])))]),
  ) as unknown as Handed<Values>;
}

export const nodesOf = <Values extends CornerValues>(values: Values): Handed<Values> =>
  Object.fromEntries(Object.entries(values).map(([name, { node }]) => [name, node])) as unknown as Handed<Values>;
