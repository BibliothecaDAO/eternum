import { createServer } from "vite";

export const createModuleServer = (config) =>
  createServer({
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { watch: null, hmr: false, ws: false },
    ...config,
  });
