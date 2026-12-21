import { describe, expect, it } from "vitest";
import { agentBriefing, COLLABORATION_HOP_LIMIT } from "../src/core/briefing.js";
import { withEngine } from "./helpers.js";

describe("roles, instructions, and collaboration", () => {
  it("saves a role and instructions and includes other agents' roles in the briefing", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      const state = await engine.saveAgentProfile(
        "demo-planner",
        "Lead planner",
        "Plan the draft, then ask Demo Coder to write it.",
      );
      const planner = state.agents.find((agent) => agent.id === "demo-planner");
      expect(planner?.assignment).toBe("Lead planner");
      expect(planner?.instructions).toContain("Demo Coder");

      const briefing = agentBriefing(planner!, state.agents);
      expect(briefing).toContain("Your role: Lead planner");
      expect(briefing).toContain("Your instructions: Plan the draft, then ask Demo Coder to write it.");
      expect(briefing).toContain("demo-coder: Demo Coder, role Coder");
    } finally {
      await cleanup();
    }
  });

  it("lets the demo agents finish a short collaboration without a consult", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await engine.setGoal("Write the short draft");
      const state = await engine.sendUserMessage("demo-planner", "Plan a short draft for the shared goal.");
      expect(state.messages.some((message) => message.text.startsWith("Consult "))).toBe(false);
      expect(
        state.messages.some(
          (message) => message.kind === "handoff" && message.fromName === "Demo Planner" && message.toName === "Demo Coder",
        ),
      ).toBe(true);
      expect(
        state.messages.some(
          (message) => message.kind === "handoff" && message.fromName === "Demo Coder" && message.toName === "Demo Planner",
        ),
      ).toBe(true);
      expect(state.messages.some((message) => message.text.includes("collaboration is complete"))).toBe(true);
      expect(state.approvals.some((item) => item.kind === "write_file")).toBe(true);
      expect(state.workspace.files).toHaveLength(0);
    } finally {
      await cleanup();
    }
  });

  it("stops a collaboration that would keep handing work back and forth", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      const state = await engine.sendUserMessage("demo-planner", "Keep collaborating");
      const hops = state.handoffs.filter((item) => item.initiatedBy === "agent");
      expect(hops.length).toBe(COLLABORATION_HOP_LIMIT);
      expect(state.messages.some((message) => message.text.includes("Collaboration stopped after 4"))).toBe(true);
    } finally {
      await cleanup();
    }
  });

  it("waits for a pasted reply when an agent addresses a manual inbox", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await engine.saveAgentProfile(
        "demo-planner",
        "Planner",
        "Ask Claude to review the plan. Claude is a manual inbox.",
      );
      const state = await engine.sendUserMessage("demo-planner", "Plan the review.");
      const handoff = state.handoffs.find((item) => item.toId === "manual-claude");
      expect(handoff?.status).toBe("waiting_for_reply");
      expect(state.messages.some((message) => message.text.includes("Waiting for a pasted reply from Claude"))).toBe(true);
      expect(state.messages.some((message) => message.fromId === "manual-claude" && message.kind === "manual")).toBe(false);
    } finally {
      await cleanup();
    }
  });
});
