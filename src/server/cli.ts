import { spawn } from "node:child_process";
import { startServer } from "./http.js";

const port = Number(process.env.SOMESORT_PORT || 7420);
const web = process.argv.includes("--web");

let started: { port: number; close: () => void };
try {
  started = await startServer({
    port,
    openBrowser: async (url) => {
      const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
      const args = process.platform === "win32" ? ["/c", "start", url] : [url];
      spawn(command, args, { stdio: "ignore", detached: true }).unref();
    },
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : "somesort could not start.");
  process.exit(1);
}

const url = `http://127.0.0.1:${started.port}`;
console.log(`somesort is running at ${url}`);
if (web) {
  console.log("Open that address in a browser. The desktop app uses the same local server.");
}
