import { readFile } from "node:fs/promises";
import { compileBlitzCommandRoutes } from "./command-routes.mjs";
import { assertEventsInSchema, eventLayouts } from "./event-layouts.mjs";
import { BLITZ_BUILD, FRONTIER_BUILD, readLogicBuild } from "./read-build.mjs";
import { readLogicSlots } from "./rule-constants.mjs";
import { writeCairo } from "./write-cairo.mjs";

const root = new URL("../", import.meta.url);
const logicClasses = await readLogicSlots(root);
const frontier = await readLogicBuild(root, FRONTIER_BUILD, logicClasses);
const blitz = await readLogicBuild(root, BLITZ_BUILD, logicClasses);
const schema = JSON.parse(await readFile(new URL("schema/schema.json", root), "utf8"));
assertEventsInSchema(schema.games.events, Object.values(blitz.artifacts).flatMap(eventLayouts));
await writeCairo("src/blitz_command_routes.cairo", compileBlitzCommandRoutes(frontier, blitz, logicClasses));
