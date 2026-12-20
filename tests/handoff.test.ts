import { describe, expect, it } from "vitest";
import { buildHandoff, handoffPrompt } from "../src/core/handoff.js";
import { addNote, emptyWorkspace, setGoal } from "../src/core/workspace.js";
import type { Agent } from "../src/core/types.js";
import { withEngine } from "./helpers.js";

const planner: Agent = {
  id: "demo-planner",
  name: "Demo Planner",
  role: "demo",
  provider: "demo",
  badge: "DEMO",
  connection: "demo",
  detail: "demo",
};

const coder: Agent = {
  id: "demo-coder",
  name: "Demo Coder",
  role: "demo",
  provider: "demo",
  badge: "DEMO",
  connection: "demo",
  detail: "demo",
};

describe("handoff", () => {
  it("carries the shared workspace with the task", () => {
    let workspace = setGoal(emptyWorkspace(), "Compare two plans");
    workspace = addNote(workspace, "Prefer the shorter path", "You");
    const handoff = buildHandoff({
      from: planner,
      to: coder,
      task: "Write the draft",
      workspace,
      initiatedBy: "user",
    });
    const prompt = handoffPrompt(handoff, planner.name);
    expect(handoff.status).toBe("delivered");
    expect(prompt).toContain("Write the draft");
    expect(prompt).toContain("Compare two plans");
    expect(prompt).toContain("Prefer the shorter path");
  });

  it("holds an agent-initiated handoff until approval and then records history", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await engine.setGoal("Finish the demo draft");
      await engine.sendUserMessage("demo-planner", "Start the handoff");
      let state = engine.snapshot();
      expect(state.handoffs[0]?.status).toBe("pending_approval");
      expect(state.messages.some((message) => message.kind === "handoff")).toBe(false);

      const approval = state.approvals.find((item) => item.kind === "handoff");
      state = await engine.decide(approval!.id, "approved");
      const delivered = state.handoffs.find((item) => item.status === "delivered");
      expect(delivered).toBeTruthy();
      const history = state.messages.find((message) => message.kind === "handoff");
      expect(history?.fromName).toBe("Demo Planner");
      expect(history?.toName).toBe("Demo Coder");
      expect(history?.text).toContain("Finish the demo draft");
      expect(state.workspace.notes.some((note) => note.author === "Demo Planner")).toBe(true);
      expect(state.usage.find((item) => item.agentId === "demo-planner")?.messagesSent).toBe(1);
      expect(state.usage.find((item) => item.agentId === "demo-coder")?.messagesSent).toBe(1);
    } finally {
      await cleanup();
    }
  });
});
