import { access } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { ACP_CATALOG, type AcpCatalogEntry } from "../providers/acp-catalog.js";

export interface CatalogStatus extends AcpCatalogEntry {
  commandFound: boolean;
  status: string;
}

export async function catalogStatus(): Promise<CatalogStatus[]> {
  const rows: CatalogStatus[] = [];
  for (const entry of ACP_CATALOG) {
    const commandFound = await commandExists(entry.command);
    rows.push({
      ...entry,
      commandFound,
      status: commandFound
        ? entry.command === "npx"
          ? "npx is available. The adapter downloads on first connect and uses the agent's own sign-in."
          : `${entry.command} is on PATH. It still needs its own sign-in.`
        : `${entry.command} was not found on PATH. Install it, then connect.`,
    });
  }
  return rows;
}

export async function commandExists(command: string): Promise<boolean> {
  if (command.includes("/") || command.includes("\\")) {
    try {
      await access(command, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }
  const paths = (process.env.PATH || "").split(path.delimiter);
  const extensions = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  for (const dir of paths) {
    for (const extension of extensions) {
      try {
        await access(path.join(dir, command + extension), constants.X_OK);
        return true;
      } catch {
        // Keep looking.
      }
    }
  }
  return false;
}
