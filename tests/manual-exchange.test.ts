import { describe, expect, it } from "vitest";
import { withEngine } from "./helpers.js";

describe("manual consult and handoff", () => {
  it("prepares a consult for Claude, waits for a pasted reply, and continues with the asking agent", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await engine.setGoal("Choose a draft");
      let state = await engine.consult({
        fromId: "demo-planner",
        toId: "manual-claude",
        question: "Which draft should we keep?",
      });
      const waiting = state.handoffs.find((item) => item.toId === "manual-claude");
      expect(waiting?.status).toBe("waiting_for_reply");
      expect(waiting?.workspaceSnapshot.goal).toBe("Choose a draft");
      const outbound = state.messages.find(
        (message) => message.kind === "manual" && message.toId === "manual-claude",
      );
      expect(outbound?.text).toContain("Which draft should we keep?");
      expect(outbound?.text).toContain("Choose a draft");

      state = await engine.pasteManualReply("manual-claude", "Keep the shorter draft.");
      expect(state.handoffs.find((item) => item.id === waiting?.id)?.status).toBe("delivered");
      expect(
        state.messages.some(
          (message) => message.fromName === "Claude" && message.toName === "Demo Planner" && message.text.includes("shorter draft"),
        ),
      ).toBe(true);
      expect(state.messages.some((message) => message.fromName === "Demo Planner" && message.kind === "agent")).toBe(true);
    } finally {
      await cleanup();
    }
  });

  it("prepares a handoff to Grok Bot and records the pasted reply", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      let state = await engine.requestHandoff({
        fromId: "demo-coder",
        toId: "manual-grok-bot",
        task: "Review the draft",
        initiatedBy: "user",
      });
      expect(state.handoffs[0]?.status).toBe("waiting_for_reply");
      expect(state.messages.some((message) => message.kind === "manual" && message.toName === "Grok Bot")).toBe(true);

      state = await engine.pasteManualReply("manual-grok-bot", "The draft is clear enough to keep.");
      expect(state.handoffs[0]?.status).toBe("delivered");
      expect(state.messages.some((message) => message.fromName === "Grok Bot" && message.text.includes("clear enough"))).toBe(
        true,
      );
      expect(
        state.messages.some(
          (message) => message.fromName === "Demo Coder" && message.kind === "agent" && message.toName === "You",
        ),
      ).toBe(true);
    } finally {
      await cleanup();
    }
  });
});
