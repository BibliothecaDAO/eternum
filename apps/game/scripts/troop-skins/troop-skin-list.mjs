export const LEAST_DYED_SHARE = 0.8;

export function meshNamed(document, name) {
  const node = document
    .getRoot()
    .listNodes()
    .find((candidate) => candidate.getName() === name && candidate.getMesh());
  if (!node) throw new Error(`The troop has no mesh named ${name}`);
  return node.getMesh();
}
