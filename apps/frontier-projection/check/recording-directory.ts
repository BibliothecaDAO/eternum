import { homedir } from "node:os";
import { join } from "node:path";

export const recordingDirectory =
  process.env.HERALD_RS_DATA ?? join(homedir(), ".local/state/flow/eternum/private/herald-rs");

if (import.meta.main) console.log(recordingDirectory);
