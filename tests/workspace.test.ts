import { describe, expect, it } from "vitest";
import {
  addDecision,
  addNote,
  emptyWorkspace,
  readWorkspaceFile,
  renderWorkspaceContext,
  safeWorkspacePath,
  setGoal,
  writeWorkspaceFile,
} from "../src/core/workspace.js";

describe("shared workspace", () => {
  it("keeps the goal, notes, decisions, and files together", () => {
    let workspace = emptyWorkspace();
    workspace = setGoal(workspace, "Ship a handoff");
    workspace = addNote(workspace, "Planner drafted the steps", "Demo Planner");
    workspace = addDecision(workspace, "Keep the draft in the workspace", "You");
    workspace = writeWorkspaceFile(workspace, "notes/draft.md", "hello", "You");

    expect(workspace.goal).toBe("Ship a handoff");
    expect(workspace.notes).toHaveLength(1);
    expect(workspace.decisions).toHaveLength(1);
    expect(readWorkspaceFile(workspace, "notes/draft.md")?.content).toBe("hello");

    const rendered = renderWorkspaceContext(workspace);
    expect(rendered).toContain("Ship a handoff");
    expect(rendered).toContain("Planner drafted the steps");
    expect(rendered).toContain("notes/draft.md");
  });

  it("rejects paths that leave the workspace", () => {
    expect(() => safeWorkspacePath("../secret.txt")).toThrow(/inside the shared workspace/);
    expect(() => safeWorkspacePath("/etc/passwd")).toThrow(/relative path/);
  });
});
