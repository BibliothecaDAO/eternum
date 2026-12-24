import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column, type UiNode } from "@/three/ui/ui-node";

interface Page {
  width: number;
  height: number;
}

const HAIR = 0.01;

type AirAbove = (url: string) => number;

const isCut = (picture: UiPlaced, list: UiPlaced, air: number): boolean =>
  picture.x < list.x - HAIR ||
  picture.y + picture.height * air < list.y - HAIR ||
  picture.x + picture.width > list.x + list.width + HAIR ||
  picture.y + picture.height > list.y + list.contentHeight + HAIR;

const cutIn = (placed: UiPlaced, list: UiPlaced | null, airAbove: AirAbove): string[] => {
  const { node, children } = placed;
  if (node.kind === "image") return list && isCut(placed, list, airAbove(node.url)) ? [node.url] : [];
  const around = node.kind === "box" && node.scroll ? placed : list;
  return children.flatMap((child) => cutIn(child, around, airAbove));
};

export const picturesCutByTheirList = (screen: UiNode, { width, height }: Page, airAbove: AirAbove): string[] => {
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  return cutIn(layout.place(screen, 0, 0, width, height), null, airAbove);
};
