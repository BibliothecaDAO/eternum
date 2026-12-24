export const outlineAcross = (clipPath, y) => {
  const outline = /^polygon\((.*)\)$/.exec(clipPath);
  if (!outline) return null;
  const corners = outline[1].split(",").map((corner) => corner.trim().split(/\s+/).map(parseFloat));
  const crossings = corners.flatMap(([x, top], index) => {
    const [nextX, nextTop] = corners[(index + 1) % corners.length];
    if (Math.min(top, nextTop) > y || Math.max(top, nextTop) < y) return [];
    return top === nextTop ? [x, nextX] : [x + ((y - top) / (nextTop - top)) * (nextX - x)];
  });
  return crossings.length > 0 ? { left: Math.min(...crossings), right: Math.max(...crossings) } : null;
};
