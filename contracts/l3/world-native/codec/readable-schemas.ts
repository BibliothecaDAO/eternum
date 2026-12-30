import grownFrom from "../schema/grown-from.json";

export const readsSchema = (current: string, served: string | undefined): boolean =>
  served === current || (served !== undefined && grownFrom.includes(served));
