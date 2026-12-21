import { app, BrowserWindow, shell } from "electron";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  await app.whenReady();
  if (process.platform === "darwin" && app.dock) {
    app.dock.setIcon(path.join(here, "../build/icon.png"));
  }
  const serverModule = await import(pathToFileURL(path.join(here, "../dist-server/server/http.js")).href);
  const started = await serverModule.startServer({
    port: 0,
    openBrowser: async (url: string) => {
      await shell.openExternal(url);
    },
  });

  const icon = path.join(here, "../build/icon.png");
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "somesort",
    icon,
    backgroundColor: "#101114",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalSignInUrl(url)) {
      void shell.openExternal(url);
      return { action: "deny" };
    }
    if (url === "about:blank") {
      return { action: "allow", overrideBrowserWindowOptions: { show: false } };
    }
    return { action: "deny" };
  });

  window.webContents.on("did-create-window", (child) => {
    const sendToBrowser = (event: { preventDefault: () => void }, url: string) => {
      if (!isExternalSignInUrl(url)) return;
      event.preventDefault();
      void shell.openExternal(url);
      if (!child.isDestroyed()) child.close();
    };
    child.webContents.on("will-navigate", sendToBrowser);
    child.webContents.on("will-redirect", sendToBrowser);
  });

  await window.loadURL(`http://127.0.0.1:${started.port}`);
}

function isExternalSignInUrl(url: string): boolean {
  return url.startsWith("https://auth.openai.com/") || url.startsWith("grokbot://");
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "somesort could not start.");
  app.quit();
});

app.on("window-all-closed", () => {
  app.quit();
});
