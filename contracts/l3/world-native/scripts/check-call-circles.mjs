import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const USE = /\buse ([\w:]+)::(?:\{([^}]*)\}|(\w+))(?: as (\w+))?;/g;
const TOKEN = /\bmod (\w+)\s*\{|\bfn (\w+)|[{};]|((?:\w+::)*\w+)(?:::<[^>(]*>)?\s*\(/g;

const moduleOf = (path) => ["crate", ...path.replace(/\.cairo$/, "").split("/")].filter((part) => part !== "lib");

const withoutCommentsAndStrings = (text) => text.replace(/\/\/.*$/gm, "").replace(/"[^"\n]*"/g, '""');

function importedNames(text) {
  const imported = new Map();
  for (const [, from, group, single, singleAlias] of text.matchAll(USE))
    for (const item of (group ?? single).split(",").map((part) => part.trim())) {
      const [name, alias = singleAlias] = item.split(" as ");
      if (name === "self") imported.set(from.split("::").at(-1), from);
      else if (name) imported.set(alias ?? name.split("::").at(-1), `${from}::${name}`);
    }
  return imported;
}

function functionsOf(path, text) {
  const functions = [];
  const scopes = [];
  let depth = 0;
  let opening = null;
  const module = () => [...moduleOf(path), ...scopes.flatMap(({ mod }) => mod ?? [])];
  for (const token of text.matchAll(TOKEN)) {
    const [symbol, mod, fn, called] = token;
    if (mod) scopes.push({ mod, depth: depth++ });
    else if (fn) opening = fn;
    else if (symbol === ";") opening = null;
    else if (symbol === "{") {
      if (opening) {
        const body = { name: [...module(), opening].join("::"), module: module(), calls: [] };
        functions.push(body);
        scopes.push({ body, depth });
        opening = null;
      }
      depth++;
    } else if (symbol === "}") {
      depth--;
      if (scopes.at(-1)?.depth === depth) scopes.pop();
    } else if (text[token.index - 1] !== ".") scopes.findLast(({ body }) => body)?.body.calls.push(called);
  }
  return functions;
}

function callGraph(dir) {
  const files = readdirSync(dir, { recursive: true })
    .filter((path) => path.endsWith(".cairo"))
    .map((path) => ({ path, text: withoutCommentsAndStrings(readFileSync(join(dir, path), "utf8")) }))
    .map(({ path, text }) => ({ imported: importedNames(text), functions: functionsOf(path, text) }));
  const graph = new Map(files.flatMap(({ functions }) => functions.map(({ name }) => [name, new Set()])));
  for (const { imported, functions } of files)
    for (const { name, module, calls } of functions)
      for (const called of calls) {
        const [head, ...rest] = called.split("::");
        const target = [called, [...module, called].join("::"), [imported.get(head), ...rest].join("::")].find((path) =>
          graph.has(path),
        );
        if (target) graph.get(name).add(target);
      }
  return graph;
}

function wayBack(graph, start) {
  const cameFrom = new Map();
  const next = [start];
  while (next.length > 0) {
    const name = next.shift();
    for (const called of graph.get(name)) {
      if (called === start) {
        const circle = [name];
        while (circle[0] !== start) circle.unshift(cameFrom.get(circle[0]));
        return circle;
      }
      if (!cameFrom.has(called)) {
        cameFrom.set(called, name);
        next.push(called);
      }
    }
  }
  return null;
}

export function callCircles(dir) {
  const graph = callGraph(dir);
  const reported = new Set();
  return [...graph.keys()].sort().flatMap((name) => {
    const circle = reported.has(name) ? null : wayBack(graph, name);
    if (!circle) return [];
    circle.forEach((member) => reported.add(member));
    return `${[...circle, name].join(" -> ")}: the compiler cuts a circle of calls where its threads happen to reach it, so the class hash changes from build to build; split the shared step into its own function`;
  });
}

export const worldSource = fileURLToPath(new URL("../src", import.meta.url));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const refusals = callCircles(worldSource);
  if (refusals.length > 0) {
    console.error(refusals.join("\n"));
    process.exit(1);
  }
  console.log("No contract function calls itself through others");
}
