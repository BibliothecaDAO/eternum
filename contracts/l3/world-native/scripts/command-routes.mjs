import { blitzCommandRoutes, commandRoutes } from "../schema/command-routes.mjs";
import { assignWireIds, familyWireIds, renderWireSerde, wireIds } from "./wire-ids.mjs";

// Replaces separately maintained command payload types, discriminants and the dispatch match.
export function compileCommandRoutes(artifacts, types, feltLength, logicClasses) {
  const logic = logicClasses.map(({ name }) => name);
  const routes = assignWireIds("commands", commandRoutes).map((route) =>
    compileRoute(route, artifacts, types, logic, feltLength),
  );
  const command = {
    type: "enum",
    name: "world_native::commands::Command",
    variants: routes.map(({ name, payload, wireId }) => ({ name, type: payload, wireId })),
  };
  return { command, cairo: renderRoutes(routes) };
}

export function blitzCommandVariants(blitz, logicClasses) {
  const logic = logicClasses.map(({ name }) => name);
  const blitzIds = new Map(wireIds.commands.map(({ name, id }) => [name, id]));
  return blitzCommandRoutes.map((route) => {
    const { payload } = compileRoute(route, blitz.artifacts, blitz.types, logic, blitz.feltLength);
    return { name: route.name, type: payload, wireId: blitzIds.get(route.name) };
  });
}

export function compileBlitzCommandRoutes(frontier, blitz, logicClasses) {
  const logic = logicClasses.map(({ name }) => name);
  const blitzNames = new Set(blitzCommandRoutes.map(({ name }) => name));
  const blitzWireNames = new Set(familyWireIds("commands", "blitz").map(({ name }) => name));
  const sharedRoutes = commandRoutes.filter(({ name }) => blitzWireNames.has(name));
  const routes = assignWireIds("commands", [...sharedRoutes, ...blitzCommandRoutes], "blitz").map((route) => {
    const build = blitzNames.has(route.name) ? blitz : frontier;
    return compileRoute(route, build.artifacts, build.types, logic, build.feltLength);
  });
  return renderRoutes(routes);
}

function compileRoute(route, artifacts, types, logic, feltLength) {
  const methods = artifacts[route.logic].flatMap((item) => (item.type === "interface" ? item.items : []));
  const matches = methods.filter(({ name }) => name === route.entrypoint);
  if (matches.length !== 1) throw new Error(`Missing or ambiguous command entrypoint ${route.entrypoint}`);
  const { inputs } = matches[0];
  if (
    ![3, 4].includes(inputs.length) ||
    inputs[0].type !== "core::integer::u32" ||
    inputs[1].type !== "core::starknet::contract_address::ContractAddress" ||
    inputs.at(-1).type !== "world_native::commands::ActionContext"
  )
    throw new Error(`Invalid command entrypoint signature ${route.entrypoint}`);
  const payload = inputs.length === 4 ? inputs[2].type : "()";
  const classIndex = logic.indexOf(route.logic);
  if (classIndex < 0) throw new Error(`Unknown command logic ${route.logic}`);
  return {
    ...route,
    payload,
    classIndex,
    itemsOffset: itemOffset(route, payload, types, feltLength),
  };
}

function itemOffset(route, payload, types, feltLength) {
  if (!route.items) return null;
  if (route.items === ".") {
    if (!isSpan(payload)) throw new Error(`Expected a list payload for ${route.name}`);
    return 0;
  }
  let offset = 0;
  for (const member of types.get(payload)?.members ?? []) {
    if (member.name === route.items) {
      if (!isSpan(member.type)) throw new Error(`Expected a list at ${route.name}.${route.items}`);
      return offset;
    }
    const width = feltLength(member.type);
    if (width === null) throw new Error(`Variable field before the bounded list: ${member.type}`);
    offset += width;
  }
  throw new Error(`Missing bounded list ${route.name}.${route.items}`);
}

const isSpan = (type) => /^core::array::(?:Span|Array)::</.test(type);

function renderRoutes(routes) {
  const lastId = Math.max(...routes.map(({ wireId }) => wireId));
  const definitions = wireIds.commands.slice(0, lastId + 1).map(({ id }) => {
    const route = routes.find(({ wireId }) => wireId === id);
    if (!route) return "    None,";
    const { classIndex, entrypoint, itemsOffset, batch } = route;
    return `    Some(CommandRoute { logic: ${classIndex}, selector: selector!("${entrypoint}"), items_offset: ${itemsOffset === null ? "None" : `Some(${itemsOffset})`}, batch: ${Boolean(batch)} }),`;
  });
  const variants = routes.map(({ name, payload }) =>
    payload === "()"
      ? `    ${name},`
      : `    ${name}: ${payload.replaceAll("world_native::", "crate::").replaceAll("core::starknet::", "starknet::")},`,
  );
  return `// @generated from schema/command-routes.mjs and the production logic ABIs. DO NOT EDIT.

#[derive(Copy, Drop)]
pub struct CommandRoute {
    pub logic: u8,
    pub selector: felt252,
    pub items_offset: Option<u32>,
    pub batch: bool,
}

pub const COMMAND_IDS: [u32; ${routes.length}] = [${routes.map(({ wireId }) => wireId).join(", ")}];
pub const COMMAND_ROUTES: [Option<CommandRoute>; ${definitions.length}] = [
${definitions.join("\n")}
];

#[derive(Copy, Drop, Debug, PartialEq)]
pub enum Command {
${variants.join("\n")}
}

${renderWireSerde(
  "Command",
  routes.map(({ name, payload, wireId }) => ({ name, type: payload, wireId })),
)}`;
}
