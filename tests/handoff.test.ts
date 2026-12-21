import { describe, expect, it } from "vitest";
import { buildHandoff, handoffPrompt } from "../src/core/handoff.js";
import { addNote, emptyWorkspace, setGoal } from "../src/core/workspace.js";
import type { Agent } from "../src/core/types.js";
import { withEngine } from "./helpers.js";

const planner: Agent = {
  id: "demo-planner",
  name: "Demo Planner",
  role: "demo",
  assignment: "Planner",
  instructions: "Plan the work, then ask Demo Coder to write the draft.",
  provider: "demo",
  badge: "DEMO",
  connection: "demo",
  detail: "demo",
};

const coder: Agent = {
  id: "demo-coder",
  name: "Demo Coder",
  role: "demo",
  assignment: "Coder",
  instructions: "Write the draft, then send the result back to Demo Planner.",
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
    expect(handoff.workspaceSnapshot.goal).toBe("Compare two plans");
    expect(prompt).toContain("Write the draft");
    expect(prompt).toContain("Compare two plans");
    expect(prompt).toContain("Prefer the shorter path");
  });

  it("routes an agent collaboration and records the workspace that traveled with it", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await engine.setGoal("Finish the demo draft");
      const state = await engine.sendUserMessage("demo-planner", "Start the handoff");
      expect(state.approvals.some((item) => item.kind === "handoff")).toBe(false);
      const delivered = state.handoffs.find((item) => item.fromId === "demo-planner" && item.toId === "demo-coder");
      expect(delivered?.status).toBe("delivered");
      const history = state.messages.find(
        (message) => message.kind === "handoff" && message.fromName === "Demo Planner" && message.toName === "Demo Coder",
      );
      expect(history?.text).toContain("Finish the demo draft");
      expect(state.workspace.notes.some((note) => note.author === "Demo Planner")).toBe(true);
      expect(state.messages.some((message) => message.fromName === "Demo Coder" && message.toName === "Demo Planner")).toBe(
        true,
      );
      expect(state.usage.find((item) => item.agentId === "demo-planner")?.messagesSent).toBeGreaterThanOrEqual(1);
      expect(state.usage.find((item) => item.agentId === "demo-coder")?.messagesSent).toBe(1);
    } finally {
      await cleanup();
    }
  });

  it("refuses a handoff to ChatGPT until the user signs in", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await expect(
        engine.requestHandoff({
          fromId: "demo-planner",
          toId: "chatgpt",
          task: "Review the plan",
          initiatedBy: "user",
        }),
      ).rejects.toThrow(/not signed in/i);
      const state = engine.snapshot();
      expect(state.handoffs).toHaveLength(0);
      expect(state.agents.find((agent) => agent.id === "chatgpt")?.connection).toBe("disconnected");
      expect(state.usage.find((item) => item.agentId === "chatgpt")?.messagesSent).toBe(0);
    } finally {
      await cleanup();
    }
  });
});
