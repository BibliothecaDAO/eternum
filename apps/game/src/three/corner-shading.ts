import { vertexStage } from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";
import { settledGraphics } from "./render-profile";

export const shadesAtCorners = (): boolean => settledGraphics()?.profile.shadesAtCorners === true;

export const atCorners = <Kind extends "float" | "vec2" | "vec3">(node: Node<Kind>): Node<Kind> =>
  shadesAtCorners() ? (vertexStage(node) as unknown as Node<Kind>) : node;
