import { newId, nowIso } from "./ids.js";
import type { Workspace, WorkspaceDecision, WorkspaceFile, WorkspaceNote } from "./types.js";

export function emptyWorkspace(): Workspace {
  return {
    goal: "",
    notes: [],
    decisions: [],
    files: [],
    updatedAt: nowIso(),
  };
}

export function cloneWorkspace(workspace: Workspace): Workspace {
  return structuredClone(workspace);
}

export function setGoal(workspace: Workspace, goal: string): Workspace {
  return { ...workspace, goal: goal.trim(), updatedAt: nowIso() };
}

export function addNote(workspace: Workspace, text: string, author: string): Workspace {
  const note: WorkspaceNote = {
    id: newId("note"),
    text: text.trim(),
    createdAt: nowIso(),
    author,
  };
  if (!note.text) throw new Error("A note needs text.");
  return {
    ...workspace,
    notes: [...workspace.notes, note],
    updatedAt: nowIso(),
  };
}

export function addDecision(workspace: Workspace, text: string, author: string): Workspace {
  const decision: WorkspaceDecision = {
    id: newId("decision"),
    text: text.trim(),
    createdAt: nowIso(),
    author,
  };
  if (!decision.text) throw new Error("A decision needs text.");
  return {
    ...workspace,
    decisions: [...workspace.decisions, decision],
    updatedAt: nowIso(),
  };
}

/** Normalize a workspace-relative path and reject escapes. */
export function safeWorkspacePath(input: string): string {
  const trimmed = input.trim().replace(/\\/g, "/");
  if (!trimmed || trimmed.startsWith("/") || trimmed.includes("\0")) {
    throw new Error("File path must be a relative path inside the shared workspace.");
  }
  const parts = trimmed.split("/").filter((part) => part && part !== ".");
  if (parts.some((part) => part === "..")) {
    throw new Error("File path must stay inside the shared workspace.");
  }
  return parts.join("/");
}

export function writeWorkspaceFile(
  workspace: Workspace,
  path: string,
  content: string,
  updatedBy: string,
): Workspace {
  const safe = safeWorkspacePath(path);
  const file: WorkspaceFile = {
    path: safe,
    content,
    updatedAt: nowIso(),
    updatedBy,
  };
  const files = workspace.files.filter((item) => item.path !== safe);
  files.push(file);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { ...workspace, files, updatedAt: nowIso() };
}

export function readWorkspaceFile(workspace: Workspace, path: string): WorkspaceFile | undefined {
  const safe = safeWorkspacePath(path);
  return workspace.files.find((file) => file.path === safe);
}

/** Text an agent receives so a handoff carries context instead of a bare prompt. */
export function renderWorkspaceContext(workspace: Workspace): string {
  const notes = workspace.notes.length
    ? workspace.notes.map((note) => `- (${note.author}) ${note.text}`).join("\n")
    : "- none";
  const decisions = workspace.decisions.length
    ? workspace.decisions.map((decision) => `- (${decision.author}) ${decision.text}`).join("\n")
    : "- none";
  const files = workspace.files.length
    ? workspace.files
        .map((file) => `### ${file.path}\n${file.content}`)
        .join("\n\n")
    : "none";

  return [
    "Shared workspace",
    `Goal: ${workspace.goal || "(not set)"}`,
    "Notes:",
    notes,
    "Decisions:",
    decisions,
    "Files:",
    files,
  ].join("\n");
}
