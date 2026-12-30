/** Tiles between two places as the chain counts a journey (geometry::distance): hex steps on its odd-row offset grid. */
export const journeyDistance = (from: { x: number; y: number }, to: { x: number; y: number }): number => {
  const axialColumn = ({ x, y }: { x: number; y: number }) => x - Math.trunc((y + (y % 2)) / 2);
  const dq = axialColumn(from) - axialColumn(to);
  const dr = from.y - to.y;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
};

export const surfaceNeighborAtDistance = (
  { x, y }: { x: number; y: number },
  direction: number,
  distance: number,
): { x: number; y: number } => {
  const column = x - (y + (y % 2)) / 2;
  const [stepped, row] = [
    [column + distance, y],
    [column, y + distance],
    [column - distance, y + distance],
    [column - distance, y],
    [column, y - distance],
    [column + distance, y - distance],
  ][direction];
  return { x: stepped + (row + (row % 2)) / 2, y: row };
};
