import { describe, expect, it } from "vitest";
import { grokBotPromptLink } from "../src/providers/manual.js";
import { usageGlance, emptyUsage, recordMessageSent, recordProviderTokens } from "../src/core/usage.js";
import { withEngine } from "./helpers.js";

describe("consult and connection status", () => {
  it("lets one agent consult another and records the exchange with workspace context", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await engine.setGoal("Compare the two drafts");
      await engine.addUserNote("Keep the shorter draft");
      const state = await engine.consult({
        fromId: "demo-planner",
        toId: "demo-coder",
        question: "Which draft should we keep?",
      });
      const record = state.handoffs.find((item) => item.kind === "consult");
      expect(record?.status).toBe("delivered");
      expect(record?.workspaceSnapshot.goal).toBe("Compare the two drafts");
      const outbound = state.messages.find(
        (message) => message.kind === "handoff" && message.fromName === "Demo Planner" && message.toName === "Demo Coder",
      );
      expect(outbound?.text).toContain("Shared workspace attached");
      expect(outbound?.text).toContain("Compare the two drafts");
      const answer = state.messages.find(
        (message) => message.fromName === "Demo Coder" && message.toName === "Demo Planner",
      );
      expect(answer?.text).toContain("Consult answer");
      expect(state.usage.find((item) => item.agentId === "demo-coder")?.messagesSent).toBe(1);
    } finally {
      await cleanup();
    }
  });

  it("refuses a ChatGPT message until the user signs in", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await expect(engine.sendUserMessage("chatgpt", "Hello")).rejects.toThrow(/not signed in/i);
    } finally {
      await cleanup();
    }
  });

  it("summarizes only measured usage", () => {
    let usage = recordMessageSent(emptyUsage("demo-planner"));
    expect(usageGlance(usage)).toBe("1 sent");
    usage = recordProviderTokens(usage, { inputTokens: 4, outputTokens: 6 });
    expect(usageGlance(usage)).toBe("1 sent · 10 tokens");
    expect(usageGlance(usage)).not.toMatch(/remaining/i);
  });

  it("builds the official Grok Bot deep link without claiming the message was sent", () => {
    const link = grokBotPromptLink("Please review the draft");
    expect(link.startsWith("grokbot://app/v1/prompt?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1] || "")).toBe("Please review the draft");
  });
});
