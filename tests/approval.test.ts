import { describe, expect, it } from "vitest";
import { assertApproved, createApproval, decideApproval } from "../src/core/approval.js";
import { withEngine } from "./helpers.js";

describe("approval gate", () => {
  it("blocks a side effect until the user approves it", () => {
    const approval = createApproval({
      kind: "write_file",
      agentId: "demo-coder",
      agentName: "Demo Coder",
      title: "Write a file",
      detail: "demo-draft.md",
      payload: { path: "demo-draft.md" },
    });
    expect(() => assertApproved(approval)).toThrow(/waiting for your approval/);
    const denied = decideApproval(approval, "denied");
    expect(() => assertApproved(denied)).toThrow(/waiting for your approval/);
  });

  it("does not write a demo file until the user approves", async () => {
    const { engine, cleanup } = await withEngine();
    try {
      await engine.sendUserMessage("demo-planner", "Please plan the draft");
      let state = engine.snapshot();
      const handoffApproval = state.approvals.find((item) => item.kind === "handoff");
      expect(handoffApproval).toBeTruthy();
      expect(state.workspace.files).toHaveLength(0);

      state = await engine.decide(handoffApproval!.id, "approved");
      const writeApproval = state.approvals.find((item) => item.kind === "write_file");
      expect(writeApproval).toBeTruthy();
      expect(state.workspace.files.find((file) => file.path === "demo-draft.md")).toBeUndefined();

      state = await engine.decide(writeApproval!.id, "denied");
      expect(state.workspace.files.find((file) => file.path === "demo-draft.md")).toBeUndefined();

      await engine.sendUserMessage("demo-coder", "Propose the draft again");
      state = engine.snapshot();
      const secondWrite = state.approvals.find((item) => item.kind === "write_file");
      expect(secondWrite).toBeTruthy();
      state = await engine.decide(secondWrite!.id, "approved");
      expect(state.workspace.files.find((file) => file.path === "demo-draft.md")?.content).toContain("DEMO");
    } finally {
      await cleanup();
    }
  });
});
