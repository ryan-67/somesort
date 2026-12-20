import { newId, nowIso } from "./ids.js";
import { cloneWorkspace, renderWorkspaceContext } from "./workspace.js";
import type { Agent, HandoffRecord, Workspace } from "./types.js";

export function buildHandoff(input: {
  from: Agent;
  to: Agent;
  task: string;
  workspace: Workspace;
  initiatedBy: "user" | "agent";
  kind?: "handoff" | "consult";
}): HandoffRecord {
  const task = input.task.trim();
  if (!task) throw new Error("A handoff needs a task.");
  if (input.from.id === input.to.id) throw new Error("An agent cannot hand work to itself.");
  return {
    id: newId("handoff"),
    at: nowIso(),
    fromId: input.from.id,
    toId: input.to.id,
    task,
    initiatedBy: input.initiatedBy,
    status: input.initiatedBy === "agent" ? "pending_approval" : "delivered",
    workspaceSnapshot: cloneWorkspace(input.workspace),
    kind: input.kind ?? "handoff",
  };
}

export function workspaceTravelSummary(workspace: Workspace): string {
  return [
    `goal "${workspace.goal || "(not set)"}"`,
    `${workspace.notes.length} notes`,
    `${workspace.decisions.length} decisions`,
    `${workspace.files.length} files`,
  ].join(", ");
}

export function handoffPrompt(handoff: HandoffRecord, fromName: string): string {
  return [
    `Handoff from ${fromName}.`,
    `Task: ${handoff.task}`,
    "",
    "Use the shared workspace below. Add notes or decisions there instead of asking the user to paste context again.",
    "",
    renderWorkspaceContext(handoff.workspaceSnapshot),
  ].join("\n");
}

export function markHandoff(handoff: HandoffRecord, status: HandoffRecord["status"]): HandoffRecord {
  return { ...handoff, status };
}
