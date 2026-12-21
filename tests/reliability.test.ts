import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { startServer } from "../src/server/http.js";
import { withEngine } from "./helpers.js";

describe("provider errors", () => {
  it("explains that ChatGPT is disconnected until the user signs in", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await expect(engine.sendUserMessage("chatgpt", "Hello")).rejects.toThrow(/Continue with ChatGPT/);
    } finally {
      await cleanup();
    }
  });

  it("explains when a coding-agent command is missing", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await engine.addAcpAgent("gemini-cli");
      await expect(engine.sendUserMessage("gemini-cli", "Hello")).rejects.toThrow(/gemini.*was not found/i);
      const agent = engine.snapshot().agents.find((item) => item.id === "gemini-cli");
      expect(agent?.connection).toBe("disconnected");
    } finally {
      await cleanup();
    }
  });

  it("explains when the local port is already in use", async () => {
    const home = await mkdtemp(path.join(os.tmpdir(), "somesort-port-"));
    process.env.SOMESORT_HOME = home;
    const first = await startServer({ port: 0 });
    try {
      await expect(startServer({ port: first.port })).rejects.toThrow(/already in use/);
    } finally {
      first.close();
      await rm(home, { recursive: true, force: true });
    }
  });
});
