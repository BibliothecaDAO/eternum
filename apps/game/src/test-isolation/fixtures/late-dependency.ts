import { writeFileSync } from "node:fs";
import { join } from "node:path";

writeFileSync(join(process.env.FILE_BOUNDARY_OUT ?? "", "late-dependency-loaded"), "");
