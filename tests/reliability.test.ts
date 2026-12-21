import { describe, expect, it } from "vitest";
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
});
