import { contextBridge, ipcRenderer } from "electron";
import { version } from "../package.json";
import { channel } from "./policy";

const bridge = Object.freeze({
  channel,
  platform: process.platform,
  version,
  openExternal: (url: string): Promise<boolean> => ipcRenderer.invoke("open-external", url),
  onFocusReturn(callback: () => void) {
    const listener = () => callback();
    ipcRenderer.on("focus-return", listener);
    return () => {
      ipcRenderer.removeListener("focus-return", listener);
    };
  },
});

contextBridge.exposeInMainWorld("realmsDesktop", bridge);
