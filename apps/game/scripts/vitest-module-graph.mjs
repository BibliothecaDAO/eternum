import { relative } from "node:path";

export const ROOT = process.cwd();

export const named = (id) => relative(ROOT, id.split("?")[0]);

const isStylesheet = (mod) => /\.css($|\?)/.test(mod.id);

const importsOf = (mod) =>
  isStylesheet(mod) ? [] : [...(mod.ssrImportedModules ?? []), ...(mod.importedModules ?? [])];

export const reachOf = (start) => {
  const seen = new Set();
  const stack = [start];
  while (stack.length > 0) {
    const mod = stack.pop();
    if (!mod?.id || seen.has(mod)) continue;
    seen.add(mod);
    stack.push(...importsOf(mod));
  }
  return seen;
};

export const pathTo = (start, isTarget) => {
  const cameFrom = new Map([[start, null]]);
  const queue = [start];
  while (queue.length > 0) {
    const mod = queue.shift();
    if (isTarget(mod)) {
      const path = [];
      for (let step = mod; step; step = cameFrom.get(step)) path.unshift(named(step.id));
      return path;
    }
    for (const next of importsOf(mod))
      if (next?.id && !cameFrom.has(next)) {
        cameFrom.set(next, mod);
        queue.push(next);
      }
  }
  return [];
};
