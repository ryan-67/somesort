import { app, BrowserWindow, shell } from "electron";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  await app.whenReady();
  const serverModule = await import(pathToFileURL(path.join(here, "../dist-server/server/http.js")).href);
  const started = await serverModule.startServer({
    port: 0,
    openBrowser: async (url: string) => {
      await shell.openExternal(url);
    },
  });

  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "somesort",
    backgroundColor: "#101114",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  await window.loadURL(`http://127.0.0.1:${started.port}`);
}

void main();

app.on("window-all-closed", () => {
  app.quit();
});
