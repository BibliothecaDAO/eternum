import { setTimeout as later } from "node:timers/promises";
import { lateLoads } from "../../utils/late-loads";

await later(300);
await lateLoads.load(() => import("./late-dependency"));
