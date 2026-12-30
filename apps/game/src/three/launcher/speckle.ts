export const speckleAt = (x: number, z: number): number => {
  const spread = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return spread - Math.floor(spread);
};

const eased = (share: number): number => share * share * (3 - 2 * share);

export const mottleAt = (x: number, z: number): number => {
  const [col, row] = [Math.floor(x), Math.floor(z)];
  const [across, down] = [eased(x - col), eased(z - row)];
  const along = (line: number) => speckleAt(col, line) * (1 - across) + speckleAt(col + 1, line) * across;
  return along(row) * (1 - down) + along(row + 1) * down;
};
