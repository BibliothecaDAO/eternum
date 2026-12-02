export function nonEmpty<T>(items: Iterable<T>): T[] {
  const list = [...items];
  if (list.length === 0) throw new Error("a check over no items checks nothing");
  return list;
}
