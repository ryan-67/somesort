import path from "node:path";
import { describe, expect, it } from "vitest";
import { AcpClient } from "../src/providers/acp-client.js";

describe("ACP client", () => {
  it("talks to a local fake agent and records returned token counts", async () => {
    const client = new AcpClient({
      command: process.execPath,
      args: [path.resolve("agents/fake-acp-agent.mjs")],
      cwd: process.cwd(),
      onPermission: async () => "denied",
    });
    try {
      await client.start();
      const reply = await client.prompt("hello");
      expect(reply.text).toContain("Fake ACP agent");
      expect(reply.usage).toEqual({ inputTokens: 3, outputTokens: 5 });
    } finally {
      client.close();
    }
  });
});
