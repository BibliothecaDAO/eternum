import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app, BrowserWindow, ipcMain, Menu, screen, shell } from "electron";
import { entryUrl, isReturn, navigation, userAgent } from "./policy";

const entry = entryUrl(process.argv, process.env.REALMS_DESKTOP_URL);
const boundsFile = join(app.getPath("userData"), "bounds.json");
let game: BrowserWindow | undefined;
let pendingReturn = process.argv.some(isReturn);

if (app.requestSingleInstanceLock()) {
  app.on("open-url", (event, url) => {
    event.preventDefault();
    if (isReturn(url)) focusGame();
  });
  app.on("second-instance", (_, args) => {
    if (args.some(isReturn)) focusGame();
  });
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(start);
} else {
  app.quit();
}

function start() {
  if (app.isPackaged) app.setAsDefaultProtocolClient("realms");
  if (process.platform === "darwin") app.configureWebAuthn?.({ platformPasskeys: true });
  Menu.setApplicationMenu(
    process.platform === "darwin"
      ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }])
      : null,
  );
  game = new BrowserWindow({
    ...windowBounds(),
    icon: join(__dirname, "icon.png"),
    webPreferences: {
      preload: require.resolve("./preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  game.on("close", saveBounds);
  game.on("closed", () => {
    game = undefined;
  });
  protectGame(game.webContents);
  game.webContents.setUserAgent(userAgent(game.webContents.getUserAgent(), app.getVersion()));
  game.webContents.on("did-finish-load", () => {
    if (pendingReturn) focusGame();
  });
  loadGame(game.webContents, entry.href);
}

function loadGame(contents: Electron.WebContents, url: string) {
  void contents.loadURL(url).catch(() => console.error("Could not load Realms"));
}

function focusGame() {
  pendingReturn = true;
  if (!game) return;
  if (game.isMinimized()) game.restore();
  game.show();
  game.focus();
  const contents = game.webContents;
  if (!contents.isLoadingMainFrame() && navigation(contents.getURL(), entry.origin) === "game") {
    pendingReturn = false;
    contents.send("focus-return");
  }
}

function protectGame(contents: Electron.WebContents) {
  contents.session.setPermissionRequestHandler((_, __, answer) => answer(false));
  contents.session.setPermissionCheckHandler(() => false);
  contents.session.on("will-download", (event) => event.preventDefault());
  contents.on("will-frame-navigate", guardNavigation);
  contents.on("will-redirect", guardNavigation);
  contents.setWindowOpenHandler(({ url }) => {
    if (navigation(url, entry.origin) === "game") loadGame(contents, url);
    else void openExternal(url);
    return { action: "deny" };
  });
  ipcMain.handle("open-external", (event, url: unknown) => {
    const frame = event.senderFrame;
    if (event.sender !== contents || frame !== contents.mainFrame || frame.origin !== entry.origin) return false;
    return openExternal(url);
  });
}

function guardNavigation(event: Electron.Event<Electron.WebContentsWillFrameNavigateEventParams>) {
  if (navigation(event.url, entry.origin) === "game") return;
  event.preventDefault();
  if (event.isMainFrame) void openExternal(event.url);
}

async function openExternal(target: unknown) {
  if (typeof target !== "string" || navigation(target, entry.origin) !== "browser") return false;
  try {
    await shell.openExternal(new URL(target).href);
    return true;
  } catch {
    return false;
  }
}

function windowBounds() {
  try {
    const { x, y, width, height } = JSON.parse(readFileSync(boundsFile, "utf8"));
    if ([x, y, width, height].every(Number.isSafeInteger) && width > 0 && height > 0) {
      const area = screen.getDisplayMatching({ x, y, width, height }).workArea;
      if (x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height) {
        return { x, y, width, height };
      }
    }
  } catch {}
  return { width: 1280, height: 800 };
}

function saveBounds() {
  if (!game) return;
  try {
    writeFileSync(boundsFile, JSON.stringify(game.getNormalBounds()));
  } catch {
    console.warn("Could not save window bounds");
  }
}
