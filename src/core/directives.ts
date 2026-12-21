export type AgentDirective =
  | { type: "handoff"; toAgentId: string; task: string }
  | { type: "workspace_note"; text: string }
  | { type: "workspace_decision"; text: string }
  | { type: "write_file"; path: string; content: string };

const FENCE = /```somesort\s*([\s\S]*?)```/g;

export function parseDirectives(text: string): { visibleText: string; directives: AgentDirective[] } {
  const directives: AgentDirective[] = [];
  const visibleText = text.replace(FENCE, (_match, body: string) => {
    for (const line of body.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as AgentDirective;
        if (isDirective(parsed)) directives.push(parsed);
      } catch {
        // Leave unreadable directive lines out of the action list.
      }
    }
    return "";
  }).trim();
  return { visibleText, directives };
}

function isDirective(value: AgentDirective): boolean {
  if (!value || typeof value !== "object" || typeof value.type !== "string") return false;
  if (value.type === "handoff") {
    return typeof value.toAgentId === "string" && typeof value.task === "string";
  }
  if (value.type === "workspace_note" || value.type === "workspace_decision") {
    return typeof value.text === "string";
  }
  if (value.type === "write_file") {
    return typeof value.path === "string" && typeof value.content === "string";
  }
  return false;
}

export function directiveInstructions(agentIds: string[]): string {
  return [
    "You are working inside somesort, a local app where several agents share one workspace.",
    "Read the shared workspace. You may add to it.",
    "To change shared memory or address another agent, end your reply with a fenced block:",
    "```somesort",
    '{"type":"workspace_note","text":"..."}',
    '{"type":"workspace_decision","text":"..."}',
    '{"type":"write_file","path":"notes.md","content":"..."}',
    '{"type":"handoff","toAgentId":"AGENT_ID","task":"..."}',
    "```",
    `Known agent ids: ${agentIds.join(", ") || "(none yet)"}.`,
    "A message to another agent is routed with the shared workspace and shown in the activity history. A file write, a command, or a send waits for the user to approve it.",
    "Do not claim a remaining plan quota. If you do not know a limit, say so.",
  ].join("\n");
}
