import { contextBridge, ipcRenderer } from "electron";
import { version } from "../package.json";
import { channel, focusReturnMessage, openExternalMessage } from "./bridge";

const bridge = Object.freeze({
  channel,
  platform: process.platform,
  version,
  openExternal: (url: string): Promise<boolean> => ipcRenderer.invoke(openExternalMessage, url),
  onFocusReturn(callback: () => void) {
    const listener = () => callback();
    ipcRenderer.on(focusReturnMessage, listener);
    return () => {
      ipcRenderer.removeListener(focusReturnMessage, listener);
    };
  },
});

contextBridge.exposeInMainWorld("realmsDesktop", bridge);
