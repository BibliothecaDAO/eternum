export const add = (a, b) => a.map((value, axis) => value + b[axis]);
export const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
export const scale = (a, factor) => a.map((value) => value * factor);
export const mix = (a, b, share) => a.map((value, axis) => value + (b[axis] - value) * share);
export const length = (a) => Math.hypot(...a);
export const normalise = (a) => scale(a, 1 / (length(a) || 1));
export const mean = (vectors) => scale(vectors.reduce(add), 1 / vectors.length);
export const centreOf = mean;
