import { relative } from "node:path";

export const ROOT = process.cwd();

export const named = (id) => relative(ROOT, id.split("?")[0]);

const isStylesheet = (mod) => /\.css($|\?)/.test(mod.id);

const importsOf = (mod) =>
  isStylesheet(mod) ? [] : [...(mod.ssrImportedModules ?? []), ...(mod.importedModules ?? [])];

const LATE_IMPORT = /\bimport\(\s*(?:\/\*[^*]*\*\/\s*)?["']([^"']+)["']/g;
const IMPORT_AT_ONCE = /\b(?:from|import)\s*["']([^"']+)["']/g;

const urlsIn = (code, form) => new Set([...code.matchAll(form)].map(([, url]) => url));

const importedLateBy = (mod) => {
  const { ssrTransformResult: ssr, transformResult: web } = mod;
  const late = new Set([...(ssr?.dynamicDeps ?? []), ...urlsIn(web?.code ?? "", LATE_IMPORT)]);
  const atOnce = new Set([...(ssr?.deps ?? []), ...urlsIn(web?.code ?? "", IMPORT_AT_ONCE)]);
  return (imported) => late.has(imported.url) && !atOnce.has(imported.url);
};

/** The modules loaded with this one: those its code imports only later, by a call, are left out. */
export const importedAtOnce = (mod) => {
  const isLate = importedLateBy(mod);
  return importsOf(mod).filter((imported) => !isLate(imported));
};

export const reachOf = (start, follow = importsOf) => {
  const seen = new Set();
  const stack = [start];
  while (stack.length > 0) {
    const mod = stack.pop();
    if (!mod?.id || seen.has(mod)) continue;
    seen.add(mod);
    stack.push(...follow(mod));
  }
  return seen;
};

export const pathTo = (start, isTarget, follow = importsOf) => {
  const cameFrom = new Map([[start, null]]);
  const queue = [start];
  while (queue.length > 0) {
    const mod = queue.shift();
    if (isTarget(mod)) {
      const path = [];
      for (let step = mod; step; step = cameFrom.get(step)) path.unshift(named(step.id));
      return path;
    }
    for (const next of follow(mod))
      if (next?.id && !cameFrom.has(next)) {
        cameFrom.set(next, mod);
        queue.push(next);
      }
  }
  return [];
};
